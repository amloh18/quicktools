/* Intent-driven dynamic document schema, creation, editing, sync, and validation engine.
   Ensures user intent determines the document and form schema — never predefined templates. */
import { z } from 'zod';
import {
  applyDocumentPatch,
  customDocTitleFromPrompt,
  documentBlueprintSchema,
  type BlueprintField,
  type BlueprintSection,
  type DocumentBlueprint,
  detectUnresolvedTemplateTokens,
} from './document-engine';
import { DOCUMENT_FAMILIES, type DocumentFamily } from '../composition/types';
import { defaultDesignForFamily, resolveDocumentFamily } from '../composition/dispatcher';

export const INTENT_KINDS = [
  'create_document',
  'edit_document',
  'summarize',
  'extract_information',
  'translate',
  'format_content',
  'general_chat',
] as const;

export type IntentKind = typeof INTENT_KINDS[number];

export const EXISTING_DOC_ACTIONS = [
  'create_new',
  'continue_existing',
  'modify_existing',
  'unclear',
] as const;

export type ExistingDocumentAction = typeof EXISTING_DOC_ACTIONS[number];

export const requestIntentSchema = z.object({
  intent: z.enum(INTENT_KINDS),
  documentFamily: z.enum(DOCUMENT_FAMILIES).optional(),
  artifactType: z.string().max(80).optional(),
  documentType: z.string().max(80).optional(),
  purpose: z.string().max(240).nullable().optional(),
  recipient: z.string().max(160).nullable().optional(),
  tone: z.string().max(60).optional(),
  language: z.string().max(60).optional(),
  requestedAction: z.string().min(1).max(300),
  existingDocumentAction: z.enum(EXISTING_DOC_ACTIONS),
  targetDocumentTitle: z.string().max(160).optional(),
  sourceText: z.string().max(2000).optional(),
  knownInformation: z.record(z.string(), z.unknown()),
  missingCriticalInformation: z.array(z.string().max(120)).max(20),
  needsClarification: z.boolean().default(false),
  clarificationQuestion: z.string().max(320).optional(),
  confidence: z.number().min(0).max(1),
}).strict();

export type RequestIntent = z.infer<typeof requestIntentSchema>;

export const DYNAMIC_FIELD_TYPES = [
  'text',
  'textarea',
  'number',
  'date',
  'select',
  'checkbox',
] as const;

export type DynamicFieldType = typeof DYNAMIC_FIELD_TYPES[number];

const UNSAFE_UI_RE = /<\s*\/?\s*(?:script|style|iframe|object|embed|svg|link|meta)\b|javascript:|on[a-z]+\s*=|<\s*[a-z][^>]*>/i;

function isSafeText(val: string | undefined): boolean {
  if (!val) return true;
  return !UNSAFE_UI_RE.test(val);
}

const safeLabelString = z.string().min(1).max(120).refine(isSafeText, 'Disallowed HTML or script content in field label');
const safeOptionalString = z.string().max(300).refine(isSafeText, 'Disallowed HTML or script content');

export const documentFieldSchema = z.object({
  id: z.string().min(1).max(64).regex(/^[a-zA-Z0-9_.-]+$/, 'Invalid field id'),
  label: safeLabelString,
  type: z.enum(DYNAMIC_FIELD_TYPES),
  required: z.boolean(),
  value: z.union([z.string().max(8000), z.number(), z.boolean()]).optional(),
  placeholder: safeOptionalString.optional(),
  helpText: safeOptionalString.optional(),
  options: z.array(z.object({
    label: safeLabelString,
    value: z.string().min(1).max(120).refine(isSafeText, 'Disallowed content in option value'),
  }).strict()).max(40).optional(),
  group: z.string().max(80).refine(isSafeText, 'Disallowed content in group').optional(),
  visibleWhen: z.object({
    fieldId: z.string().min(1).max(64),
    equals: z.union([z.string(), z.number(), z.boolean(), z.null()]),
  }).strict().optional(),
  validation: z.record(z.string(), z.unknown()).optional(),
}).strict().superRefine((field, ctx) => {
  if (field.type === 'select' && (!field.options || !field.options.length)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['options'], message: 'Select field requires at least one option' });
  }
});

export type DocumentField = z.infer<typeof documentFieldSchema>;

export const documentDefinitionSchema = z.object({
  title: z.string().min(1).max(160).refine(isSafeText, 'Disallowed content in title'),
  documentType: z.string().min(1).max(80),
  artifactType: z.string().min(1).max(80),
  purpose: z.string().min(1).max(240),
  recipient: z.string().max(160).nullable().optional(),
  tone: z.string().max(60).default('formal'),
  hideBrandHeader: z.boolean().default(true),
  fields: z.array(documentFieldSchema).min(1).max(30),
  sections: z.array(z.object({
    id: z.string().min(1).max(64),
    heading: z.string().max(160).optional(),
    bodyTemplate: z.string().max(10000),
  }).strict()).min(1).max(20),
  body: z.string().max(20000),
  missingCriticalInformation: z.array(z.string().max(120)).max(20),
}).strict();

export type DocumentDefinition = z.infer<typeof documentDefinitionSchema>;

export interface ActiveDocSummary {
  id?: string;
  title?: string;
  documentType?: string;
  purpose?: string;
  recipient?: string;
  mode?: string;
  fieldKeys?: string[];
  values?: Record<string, unknown>;
  body?: string;
}

export interface AnalyzeIntentOptions {
  activeDocument?: ActiveDocSummary | null;
  existingDocuments?: ActiveDocSummary[];
  pendingIntent?: RequestIntent | null;
  activePill?: string | null;
  recentMessages?: string[];
  recentAssistantMessages?: string[];
}

export interface ValidationReport {
  ok: boolean;
  issues: string[];
  unresolvedTokens: string[];
  missingRequiredFields: Array<{ key: string; label: string }>;
  unrelatedTermsFound: string[];
}

function cleanSpaces(s: string): string {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

function titleCase(s: string): string {
  return cleanSpaces(s)
    .split(' ')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function extractMatch(text: string, re: RegExp): string | undefined {
  const m = text.match(re);
  return m && m[1] ? cleanSpaces(m[1]) : undefined;
}

function sanitizeKnown(val: unknown): string | number | boolean | undefined {
  if (val == null) return undefined;
  if (typeof val === 'boolean' || typeof val === 'number') return val;
  const s = String(val).trim();
  if (!s || /\{\{[^}]+\}\}/.test(s)) return undefined;
  return s;
}

/** Extract only facts explicitly stated in the user's message — never invent names, numbers, or addresses. */
export function extractKnownInformation(text: string): Record<string, unknown> {
  const src = cleanSpaces(text);
  const info: Record<string, unknown> = {};

  const myName =
    extractMatch(src, /\bmy name is\s+([A-Z][a-zA-Z.'-]+(?:\s+[A-Z][a-zA-Z.'-]+){0,3})\b/)
    || extractMatch(src, /\badd my name(?: as)?\s+([A-Z][a-zA-Z.'-]+(?:\s+[A-Z][a-zA-Z.'-]+){0,3})\b/i);
  if (myName) info.sender_name = myName;

  // Extract explicit dates like 20/12/2026, 20-12-2026, 2026-12-20
  const dmyMatch = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/.exec(src);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0');
    const mm = dmyMatch[2].padStart(2, '0');
    const yyyy = dmyMatch[3];
    if (Number(mm) >= 1 && Number(mm) <= 12 && Number(dd) >= 1 && Number(dd) <= 31) {
      info.letter_date = `${yyyy}-${mm}-${dd}`;
    }
  } else {
    const ymdMatch = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(src);
    if (ymdMatch) {
      info.letter_date = `${ymdMatch[1]}-${ymdMatch[2].padStart(2, '0')}-${ymdMatch[3].padStart(2, '0')}`;
    }
  }

  // Extract from <Origin> to <Destination> route
  const routeMatch = /\bfrom\s+([A-Za-z][A-Za-z0-9\s.'-]{1,30}?)\s+to\s+([A-Za-z][A-Za-z0-9\s.'-]{1,30}?)(?=\s+(?:on|dated|at|for|in|by)\b|[,.]|$)/i.exec(src);
  if (routeMatch) {
    const orig = titleCase(routeMatch[1]);
    const dest = titleCase(routeMatch[2]);
    if (!/^(collect|send|transport|move|ship)$/i.test(orig)) info.origin_station = orig;
    if (!/^(collect|send|transport|move|ship|the|station|railway)$/i.test(dest)) info.destination_station = dest;
  }

  const station = extractMatch(src, /\b(?:from|at)\s+([A-Za-z][A-Za-z0-9.'-]*(?:\s+[A-Za-z0-9.'-]+){0,2}\s+railway\s+station)\b/i)
    || extractMatch(src, /\b([A-Z][a-zA-Z0-9.'-]*(?:\s+[A-Z][a-zA-Z0-9.'-]+){0,2}\s+railway\s+station)\b/);
  if (station) info.railway_station = titleCase(station);
  else if (info.origin_station && /\brailway|station\b/i.test(src)) {
    info.railway_station = `${String(info.origin_station)} Railway Station`;
  }

  const authBrother = /\bauthori[sz]e\s+my\s+(brother|sister|father|mother|friend|colleague|spouse|husband|wife|son|daughter)\b/i.exec(src);
  if (authBrother) {
    const rel = authBrother[1].toLowerCase();
    info.relationship = titleCase(rel);
    const named = extractMatch(src, new RegExp(`\\bmy\\s+${rel}\\s+(?:named\\s+)?([A-Z][a-zA-Z.'-]+(?:\\s+[A-Z][a-zA-Z.'-]+){0,2})`, 'i'));
    if (named && !/^(to|for|from|at|on)$/i.test(named)) info.authorised_person = named;
  }

  const itemMatch =
    extractMatch(src, /\b(?:collect|transport|shift|book|transfer|reque?st|requst|send|move)\s+(?:my\s+|a\s+|an\s+|the\s+)?(vehicle|bike|motorcycle|scooter|parcel|package|luggage|consignment|car|goods)\b/i)
    || extractMatch(src, /\b(vehicle|parcel|bike|motorcycle|scooter|luggage|consignment|car)\b/i);
  if (itemMatch) info.item_description = titleCase(itemMatch);

  if (/\bstation\s+master\b/i.test(src)) info.recipient = 'The Station Master';
  else if (/\brailway\s+officer\b/i.test(src)) info.recipient = 'The Railway Officer';

  const pnr = extractMatch(src, /\b(?:pnr|consignment|parcel|ticket)\s*(?:no\.?|number|#|:)?\s*([A-Z0-9-]{4,20})\b/i);
  if (pnr && !/^(if|is|for|and|the|number|optional)$/i.test(pnr)) {
    if (/pnr|ticket/i.test(src)) info.ticket_pnr = pnr.toUpperCase();
    else info.consignment_number = pnr.toUpperCase();
  }

  const destCountry = extractMatch(src, /\b(?:student\s+)?visa(?:\s+cover(?:ing)?\s+letter)?\s+(?:for|to|in)\s+(?:studying\s+in\s+|study\s+in\s+)?([A-Z][a-zA-Z\s]{2,30}?)(?:\s+(?:at|for|in|,|\.)|$)/);
  if (destCountry) info.destination_country = destCountry;

  const customer = extractMatch(src, /\binvoice\s+(?:for|to)\s+([A-Z][a-zA-Z0-9&.'-]+(?:\s+[A-Z][a-zA-Z0-9&.'-]+){0,3})/);
  if (customer && !/^(my|a|an|the)\s+customer$/i.test(customer)) info.customer_name = customer;

  const translateTo = extractMatch(src, /\btranslate(?:\s+this|\s+it|\s+the\s+document)?\s+(?:to|into)\s+([A-Za-z][a-zA-Z-]{1,30})\b/i);
  if (translateTo) info.target_language = titleCase(translateTo);

  const recipientChange = extractMatch(src, /\bchange\s+(?:the\s+)?recipient\s+to\s+(?:the\s+)?([^,.!?\n]{2,80})/i);
  if (recipientChange) info.recipient = cleanSpaces(recipientChange);

  const guestCountMatch = /\b(\d{1,4})\s+(?:mock\s+)?(?:people|guests|invitees|persons|members|attendees)\b/i.exec(src);
  if (guestCountMatch) {
    info.guest_count = guestCountMatch[1];
  }

  const venueMatch = extractMatch(src, /\b(?:at|venue[:\s]+)\s+([A-Z][a-zA-Z0-9\s.'&-]{2,60}?)(?=\s+(?:on|at|from|for)\b|[,.]|$)/);
  if (venueMatch && !/\brailway\s+station\b/i.test(venueMatch) && !/^(my|our|the)\s+/i.test(venueMatch)) {
    info.venue = venueMatch;
  }

  const timeMatch = /\b(\d{1,2}(?::\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)(?:\s+onwards)?)\b/i.exec(src);
  if (timeMatch) {
    info.event_time = cleanSpaces(timeMatch[1]).toUpperCase();
  }

  const explicitOccasion =
    extractMatch(src, /\b([a-zA-Z0-9\s&'-]{2,45}?)\s+(?:invitation|invite)\b/i)
    || extractMatch(src, /\b(?:invitation|invite)\s+(?:for|to)\s+(?:a|an|the|our|my)?\s*([^,.!?\n]{2,60})/i);
  if (explicitOccasion) {
    let occ = explicitOccasion
      .replace(/^(?:.*?\b(?:document|doc|page|letter|draft)\b\s*)+/i, '')
      .replace(/^(?:(?:nice|great|ok|okay|please|create|make|generate|prepare|build|draft|write|new|start|issue)\s+(?:me\s+|it\s+|us\s+)?(?:as\s+)?(?:a|an|the|my)?\s*(?:saying|titled|called)?\s*)+/i, '')
      .replace(/^(?:it|a|an|the|my|our|saying|titled|called)\s+/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (
      occ
      && occ.length >= 3
      && !/\b(?:create|make|generate|document|doc|saying|make it|people|mock)\b/i.test(occ)
      && !/^(?:a|an|the|it|document|doc|saying|people|\d+\s*(?:mock\s+)?(?:people|guests|invitees|persons)|for\s+people)$/i.test(occ)
      && !/^\d+\s*(?:mock\s+)?(?:people|guests|invitees|persons)$/i.test(occ)
    ) {
      info.event_title = titleCase(occ);
    }
  }

  return info;
}

/** Extract an explicit numbered/bulleted invitee or recipient list from prior conversation messages. Never invents names. */
function extractInviteeListFromConversation(texts: string[]): string | undefined {
  for (let i = texts.length - 1; i >= 0; i -= 1) {
    const raw = String(texts[i] || '').trim();
    if (!raw) continue;
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const items: string[] = [];
    for (const line of lines) {
      const m = /^(?:\d{1,2}[.)]\s+|[-*•]\s+)(.{2,90})$/.exec(line);
      if (m && m[1]) {
        const entry = cleanSpaces(m[1]).replace(/\*\*([^*]+)\*\*/g, '$1');
        // Exclude prose instructions or step lists
        if (!/^(step\s+\d+|select\b|click\b|open\b|fill\b|download\b|what\s+is\b|for\s+example\b)/i.test(entry)) {
          items.push(`${items.length + 1}. ${entry}`);
        }
      }
    }
    if (items.length >= 2) {
      return items.slice(0, 30).join('\n');
    }
  }
  return undefined;
}

function detectDomainIntent(text: string): {
  documentFamily?: DocumentFamily;
  documentType?: string;
  artifactType?: string;
  purpose?: string | null;
  recipient?: string | null;
  tone?: string;
  needsClarification?: boolean;
  clarificationQuestion?: string;
  missing?: string[];
} {
  const s = cleanSpaces(text);
  const low = s.toLowerCase();

  // Academic marksheet / transcript -> academic_record family (never a flow paragraph document)
  if (/\b(marksheet|marks\s*sheet|academic\s+transcript|transcript|grade\s*sheet|report\s*card|statement\s+of\s+marks)\b/i.test(low)) {
    return {
      documentFamily: 'academic_record',
      documentType: 'academic_marksheet',
      artifactType: 'academic_record',
      purpose: 'Create structured academic marksheet or transcript',
      recipient: null,
      tone: 'formal',
      needsClarification: false,
      missing: ['institution', 'student_name', 'student_id', 'programme'],
    };
  }

  // Identity card / badge / pass -> identity_card family (fixed CR80 card canvas)
  if (/\b(id\s*card|identity\s*card|student\s+id|employee\s+id|visitor\s+pass|membership\s+card|staff\s+badge|access\s+badge)\b/i.test(low)) {
    return {
      documentFamily: 'identity_card',
      documentType: 'identity_card',
      artifactType: 'identity_card',
      purpose: 'Create identity card or credential pass',
      recipient: null,
      tone: 'professional',
      needsClarification: false,
      missing: ['organisation', 'person_name', 'designation', 'id_number'],
    };
  }

  // Certificates & credentials -> certificate family (designed canvas, not prose letter)
  if (/\b(degree\s+certificate|graduation\s+certificate|bonafide\s+certificate|experience\s+certificate|employment\s+certificate|appreciation\s+certificate|participation\s+certificate|completion\s+certificate|award\s+certificate|certificate)\b/i.test(low)) {
    const certKind = /degree|graduation/i.test(low) ? 'degree_certificate'
      : /bonafide/i.test(low) ? 'bonafide_certificate'
      : /experience|employment/i.test(low) ? 'experience_certificate'
      : 'award_certificate';
    return {
      documentFamily: 'certificate',
      documentType: certKind,
      artifactType: 'certificate',
      purpose: `Create ${certKind.replace(/_/g, ' ')}`,
      recipient: null,
      tone: 'formal',
      needsClarification: false,
      missing: ['issuing_authority', 'recipient_name', 'qualification'],
    };
  }

  // Payslip / structured financial -> structured_financial family
  if (/\b(payslip|salary\s*slip|pay\s*stub)\b/i.test(low)) {
    return {
      documentFamily: 'structured_financial',
      documentType: 'payslip',
      artifactType: 'payslip',
      purpose: 'Create structured employee payslip',
      recipient: 'Employee',
      tone: 'professional',
      needsClarification: false,
      missing: ['employee_name', 'pay_period', 'basic_salary'],
    };
  }

  // Railway specific
  const mentionsRailway = /\brailway|station master|station manager|railways\b/i.test(low);
  if (mentionsRailway) {
    if (/\bauthori[sz]e|authori[sz]ation|collect\b.*\b(parcel|bike|motorcycle|scooter|package|luggage|consignment)|collect\b.*\brailway/i.test(low)) {
      return {
        documentType: 'railway_parcel_authorisation',
        artifactType: 'authorisation_letter',
        purpose: 'Authorise representative to collect parcel or vehicle from railway station',
        recipient: 'Station Master / Parcel Office, Railway Officer',
        tone: 'formal',
        needsClarification: false,
        missing: ['sender_name', 'authorised_person', 'consignment_number'],
      };
    }
    if (/\bcomplaint|complain|grievance|delay|lost luggage|overcharg|misbehav|refund|compensation\b/i.test(low)) {
      return {
        documentType: 'railway_complaint',
        artifactType: 'complaint_letter',
        purpose: 'Submit formal complaint to railway authority',
        recipient: 'The Station Master / Railway Officer',
        tone: 'formal',
        needsClarification: false,
        missing: ['sender_name', 'incident_date', 'incident_description', 'expected_resolution'],
      };
    }
    if (/\b(permission|no objection|noc|refund|cancel|booking|reque?st|requst|transport|dispatch|transfer|shift|send|move|vehicle|bike|parcel|luggage|goods)\b/i.test(low)) {
      const k = extractKnownInformation(s);
      const item = k.item_description ? String(k.item_description).toLowerCase() : 'parcel / vehicle';
      const route = (k.origin_station && k.destination_station)
        ? ` from ${k.origin_station} to ${k.destination_station}`
        : (k.origin_station ? ` from ${k.origin_station}` : '');
      const dateSuffix = k.letter_date ? ` on ${k.letter_date}` : '';
      return {
        documentFamily: 'flow_document',
        documentType: 'railway_formal_request',
        artifactType: 'formal_letter',
        purpose: k.origin_station || k.item_description
          ? `Request railway ${item} booking / transport${route}${dateSuffix}`
          : s,
        recipient: k.recipient ? String(k.recipient) : (/\bstation\s+master\b/i.test(low) ? 'The Station Master' : 'The Railway Officer'),
        tone: 'formal',
        needsClarification: false,
        missing: ['sender_name', 'requested_action'],
      };
    }
    // Ambiguous railway letter — Rule A: ask natural clarifying question BEFORE creating/selecting template
    return {
      documentType: undefined,
      artifactType: 'formal_letter',
      purpose: null,
      recipient: 'Railway Officer',
      tone: 'formal',
      needsClarification: true,
      clarificationQuestion: 'What is the letter about? For example, a parcel or bike shipment, a complaint, or a permission request?',
      missing: ['letter_purpose'],
    };
  }

  // Invoice -> structured_financial family
  if (/\b(invoice|proforma|tax bill)\b/i.test(low) && /\b(create|make|generate|draft|write|new|build|prepare|for)\b/i.test(low)) {
    return {
      documentFamily: 'structured_financial',
      documentType: 'invoice',
      artifactType: 'invoice',
      purpose: 'Create customer invoice',
      recipient: extractKnownInformation(s).customer_name ? String(extractKnownInformation(s).customer_name) : 'Customer',
      tone: 'professional',
      needsClarification: false,
      missing: ['customer_name', 'line_items'],
    };
  }

  // Student visa cover letter
  if (/\bstudent\s+visa|visa\s+cover(?:ing)?\s+letter|sop\b/i.test(low)) {
    return {
      documentType: 'student_visa_cover_letter',
      artifactType: 'cover_letter',
      purpose: 'Support student visa application',
      recipient: 'The Visa Officer',
      tone: 'formal',
      needsClarification: false,
      missing: ['applicant_name', 'destination_country', 'institution', 'programme', 'funding_details'],
    };
  }

  // School leave letter
  if (/\b(principal|school|college|teacher)\b/i.test(low) && /\bleave\b/i.test(low)) {
    return {
      documentType: 'school_leave_request',
      artifactType: 'leave_letter',
      purpose: 'Request leave of absence from school principal',
      recipient: 'The Principal',
      tone: 'formal',
      needsClarification: false,
      missing: ['student_name', 'school_name', 'leave_start_date', 'leave_end_date', 'leave_reason'],
    };
  }

  // Job reference / recommendation letter
  if (/\b(job|employment|work)\s+(reference|recommendation)\s+letter\b|\breference\s+letter\b/i.test(low)) {
    return {
      documentType: 'job_reference_letter',
      artifactType: 'reference_letter',
      purpose: 'Provide professional job reference for a candidate',
      recipient: 'Hiring Manager / To Whom It May Concern',
      tone: 'professional',
      needsClarification: false,
      missing: ['referee_name', 'candidate_name', 'candidate_role', 'key_achievements'],
    };
  }

  // Event / party / ceremony invitation -> tailored invitation flow document
  if (/\b(invitation|invite|rsvp)\b/i.test(low)) {
    const knownInv = extractKnownInformation(s);
    const eventTitle = typeof knownInv.event_title === 'string' ? knownInv.event_title : '';
    const missing: string[] = [];
    if (!eventTitle) missing.push('event_title');
    if (!knownInv.host_name) missing.push('host_name');
    if (!knownInv.letter_date) missing.push('event_date');
    if (!knownInv.venue) missing.push('venue');
    missing.push('invitees');
    return {
      documentFamily: 'flow_document',
      documentType: 'event_invitation',
      artifactType: 'invitation',
      purpose: eventTitle ? `Invitation for ${eventTitle}` : 'Create an event invitation',
      recipient: 'Guests / Invitees',
      tone: 'warm',
      needsClarification: false,
      missing,
    };
  }

  // Named flow-document categories (notice, announcement, memo, proposal, report, policy, meeting minutes)
  // Require an explicit document-creation cue so conversational chat like "Help me detailed price report of bitcoin"
  // answers normally in chat instead of hijacking the conversation with a document.
  const structuredFlowMatch = /\b(notice|announcement|circular|memo|memorandum|proposal|report|minutes\s+of\s+meeting|meeting\s+minutes|policy|resignation\s+letter|offer\s+letter|cover\s+letter|recommendation\s+letter)\b/i.exec(low);
  const explicitFlowCue = /\b(?:create|make|generate|prepare|build|draft|write|start|open)\s+(?:me\s+)?(?:a|an|the|new)?\s*(?:[\w-]+\s+){0,3}(?:document|doc|pdf|template|notice|announcement|circular|memo|memorandum|proposal|report|minutes(?:\s+of\s+meeting)?|policy|resignation\s+letter|offer\s+letter|cover\s+letter|recommendation\s+letter)\b/i.test(low)
    || /\b(?:document|doc|template|printable|pdf)\b/i.test(low);
  if (structuredFlowMatch && explicitFlowCue && !/\bletter\b/i.test(low.replace(structuredFlowMatch[0], ''))) {
    const cleanTopic = customDocTitleFromPrompt(s);
    const kind = structuredFlowMatch[1].toLowerCase().replace(/\s+/g, '_');
    const isGenericKindOnly = cleanTopic.toLowerCase() === structuredFlowMatch[1].toLowerCase();
    return {
      documentFamily: 'flow_document',
      documentType: 'general_document',
      artifactType: kind,
      purpose: isGenericKindOnly ? `Create ${structuredFlowMatch[1].toLowerCase()}` : cleanTopic,
      recipient: extractMatch(s, /\b(?:to|for)\s+(?:the\s+)?([A-Za-z][A-Za-z\s.'-]{1,45}?)(?:\s+(?:about|regarding|on|for)|[,.]|$)/i) || null,
      tone: 'professional',
      needsClarification: false,
      missing: ['prepared_by', 'summary', 'details'],
    };
  }

  // Explicit "document saying <topic>" / "document titled <topic>" / "document about <topic>"
  const docSayingTopic = extractMatch(s, /\b(?:document|doc)\s+(?:saying|titled|called|named|about|for|regarding)\s+(.+)$/i);
  if (docSayingTopic) {
    const cleanTopic = customDocTitleFromPrompt(docSayingTopic);
    if (cleanTopic && !/^(?:custom\s+document|document|doc)$/i.test(cleanTopic)) {
      return {
        documentFamily: 'flow_document',
        documentType: 'general_document',
        artifactType: 'document',
        purpose: cleanTopic,
        recipient: null,
        tone: 'professional',
        needsClarification: false,
        missing: ['prepared_by', 'details'],
      };
    }
  }

  // Bare / vague document creation request without type or purpose ("create me a document", "make a doc", "i need a document")
  const strippedVague = s
    .replace(/^(?:(?:nice|great|ok|okay|please|hey|hi|hello|can\s+you|could\s+you|would\s+you|i\s+(?:want|need)(?:\s+you)?(?:\s+to)?)\s+)+/i, '')
    .trim();
  if (/^(?:(?:create|make|generate|prepare|build|draft|write|start|new)(?:\s+me)?(?:\s+a|\s+an|\s+the)?\s+)?(?:document|doc|file)(?:\s+for\s+me)?[.?!]*$/i.test(strippedVague)) {
    return {
      documentFamily: 'flow_document',
      documentType: undefined,
      artifactType: 'document',
      purpose: null,
      recipient: null,
      tone: 'professional',
      needsClarification: true,
      clarificationQuestion: 'What kind of document would you like to create (for example, an invitation, letter, notice, memo, proposal, or report), and who is it for?',
      missing: ['document_type', 'purpose'],
    };
  }

  // Email drafting
  if (/\b(write|draft|compose|create)\s+(?:an?\s+)?email\b/i.test(low)) {
    const about = extractMatch(s, /\bemail\s+(?:about|asking\s+for|regarding|for|to)\s+(.+)$/i) || s;
    const hasTopic = /\b(about|asking|regarding|requesting|follow|update|delivery|meeting|invoice|offer|leave)\b/i.test(low);
    return {
      documentType: 'email_draft',
      artifactType: 'email',
      purpose: hasTopic ? about : null,
      recipient: extractMatch(s, /\bto\s+([A-Za-z][A-Za-z\s.'-]{1,40})(?:\s+(?:about|asking|regarding|for)|$)/i) || null,
      tone: 'professional',
      needsClarification: !hasTopic,
      clarificationQuestion: !hasTopic ? 'Who is the email for, and what should it communicate?' : undefined,
      missing: hasTopic ? ['recipient_name', 'sender_name'] : ['email_purpose'],
    };
  }

  // Generic letter request
  if (/\b(write|draft|create|compose|prepare)\s+(?:a\s+|an\s+)?(?:formal\s+)?letter\b/i.test(low)) {
    const recipient = extractMatch(s, /\bto\s+(?:the\s+)?([A-Za-z][A-Za-z\s.'-]{1,45}?)(?:\s+(?:requesting|regarding|about|for|to\s+[a-z])|[,.]|$)/i) || null;
    const explicitPurpose = extractMatch(s, /\b(?:requesting|regarding|about|to\s+(?:authorise|authorize|complain|apply|request|explain|inform))\s+(.+)$/i);
    if (!explicitPurpose) {
      return {
        documentType: undefined,
        artifactType: 'formal_letter',
        purpose: null,
        recipient,
        tone: 'formal',
        needsClarification: true,
        clarificationQuestion: recipient
          ? `What is the letter to ${recipient} about? Share the main purpose so I can draft it and prepare the right fields.`
          : 'Who is the letter addressed to, and what is it about?',
        missing: ['letter_purpose', ...(recipient ? [] : ['recipient'])],
      };
    }
    return {
      documentType: 'custom_formal_letter',
      artifactType: 'formal_letter',
      purpose: explicitPurpose,
      recipient: recipient || 'Recipient',
      tone: 'formal',
      needsClarification: false,
      missing: ['sender_name', 'recipient_name'],
    };
  }

  // Generic "start a completely different document"
  if (/\b(start|create|make|open|new)\b.*\b(different|another|new|separate)\s+(document|doc|letter)\b/i.test(low)) {
    return {
      documentType: undefined,
      artifactType: 'document',
      purpose: null,
      recipient: null,
      tone: 'professional',
      needsClarification: true,
      clarificationQuestion: 'Sure — I will keep your current document unchanged. What new document or letter would you like to create?',
      missing: ['document_purpose'],
    };
  }

  return {};
}

function docMatchesReference(doc: ActiveDocSummary, text: string): boolean {
  const low = text.toLowerCase();
  const titleWords = String(doc.title || '').toLowerCase().split(/\s+/).filter((w) => w.length >= 4);
  const typeWords = String(doc.documentType || '').toLowerCase().split(/[_\s]+/).filter((w) => w.length >= 4);
  const tokens = new Set([...titleWords, ...typeWords]);
  let hits = 0;
  tokens.forEach((tok) => {
    if (low.includes(tok)) hits += 1;
  });
  return hits >= 1;
}

/** Deterministic + guardrailed request intent analyser (Rules A–D). */
export function analyzeRequestIntent(input: string, opts: AnalyzeIntentOptions = {}): RequestIntent {
  const raw = cleanSpaces(input);
  const activeDoc = opts.activeDocument || null;
  const existingDocs = opts.existingDocuments || (activeDoc ? [activeDoc] : []);
  const pending = opts.pendingIntent || null;

  if (!raw) {
    return requestIntentSchema.parse({
      intent: 'general_chat',
      requestedAction: 'Clarify empty message',
      existingDocumentAction: activeDoc ? 'continue_existing' : 'unclear',
      knownInformation: {},
      missingCriticalInformation: ['user_request'],
      needsClarification: true,
      clarificationQuestion: 'Tell me what document you want to create or edit, or what task you need help with.',
      confidence: 0.99,
    });
  }

  // Handle answer to a pending clarification question (preserve ALL prior chat context & known facts!)
  const assistantHistory = Array.isArray(opts.recentAssistantMessages) ? opts.recentAssistantMessages : [];
  const userHistory = Array.isArray(opts.recentMessages) ? opts.recentMessages : [];
  const carryInvitees = extractInviteeListFromConversation([...assistantHistory, ...userHistory]);

  if (pending && pending.needsClarification) {
    const recentTail = userHistory.slice(-3).join(' ');
    const priorContext = cleanSpaces([pending.sourceText || '', recentTail].filter(Boolean).join(' '));
    const combinedText = cleanSpaces([priorContext, raw].filter(Boolean).join(' '));
    const resolvedDomain = detectDomainIntent(`${pending.recipient || ''} ${combinedText}`);
    const known: Record<string, unknown> = {
      ...extractKnownInformation(priorContext),
      ...(pending.knownInformation || {}),
      ...extractKnownInformation(raw),
    };
    if (carryInvitees && !known.invitees) known.invitees = carryInvitees;
    if (resolvedDomain.documentType) {
      return requestIntentSchema.parse({
        intent: 'create_document',
        documentFamily: resolvedDomain.documentFamily || pending.documentFamily || 'flow_document',
        artifactType: resolvedDomain.artifactType || pending.artifactType || 'formal_letter',
        documentType: resolvedDomain.documentType,
        purpose: (pending.purpose && !/^(write|generate|create)\b/i.test(pending.purpose) ? pending.purpose : null) || resolvedDomain.purpose || combinedText,
        recipient: String(known.recipient || resolvedDomain.recipient || pending.recipient || '') || null,
        tone: resolvedDomain.tone || pending.tone || 'formal',
        requestedAction: `Create ${resolvedDomain.documentType.replace(/_/g, ' ')}`,
        existingDocumentAction: 'create_new',
        sourceText: combinedText,
        knownInformation: known,
        missingCriticalInformation: resolvedDomain.missing || [],
        needsClarification: false,
        confidence: 0.93,
      });
    }
    // User gave a clear specific purpose even if not a named preset
    if (raw.split(/\s+/).length >= 3 && !/\b(hi|hello|help|ok|yes|no|letter)\b/i.test(raw)) {
      return requestIntentSchema.parse({
        intent: 'create_document',
        documentFamily: pending.documentFamily || 'flow_document',
        artifactType: pending.artifactType || 'formal_letter',
        documentType: 'custom_formal_letter',
        purpose: cleanSpaces([pending.purpose || '', raw].filter(Boolean).join(' — ')),
        recipient: String(known.recipient || pending.recipient || '') || null,
        tone: pending.tone || 'formal',
        requestedAction: `Create document for: ${combinedText}`,
        existingDocumentAction: 'create_new',
        sourceText: combinedText,
        knownInformation: known,
        missingCriticalInformation: ['sender_name'],
        needsClarification: false,
        confidence: 0.88,
      });
    }
  }

  const low = raw.toLowerCase();
  const known: Record<string, unknown> = extractKnownInformation(raw);
  if (carryInvitees && !known.invitees && /\b(invitation|invite|rsvp|guests?|people|list)\b/i.test(low)) {
    known.invitees = carryInvitees;
  }

  // Explicit request to continue/resume an existing document in workspace
  if (/\b(continue|resume|go back to|switch back to|open my existing)\b/i.test(low)) {
    const matched = existingDocs.find((d) => docMatchesReference(d, raw)) || activeDoc;
    if (matched) {
      return requestIntentSchema.parse({
        intent: 'edit_document',
        artifactType: 'existing_document',
        documentType: matched.documentType,
        purpose: matched.purpose || `Continue ${matched.title || 'existing document'}`,
        recipient: matched.recipient || null,
        requestedAction: `Continue existing document: ${matched.title || 'Untitled'}`,
        existingDocumentAction: 'continue_existing',
        targetDocumentTitle: matched.title,
        knownInformation: known,
        missingCriticalInformation: [],
        needsClarification: false,
        confidence: 0.94,
      });
    }
  }

  // Natural-language non-creation utilities work regardless of selected pill
  if (opts.activePill === 'summarize' || /\b(summari[sz]e|tldr|tl;dr|give me a summary|need a summary)\b/i.test(low)) {
    return requestIntentSchema.parse({
      intent: 'summarize',
      requestedAction: 'Summarize provided or active content',
      existingDocumentAction: activeDoc ? 'continue_existing' : 'unclear',
      knownInformation: known,
      missingCriticalInformation: [],
      needsClarification: false,
      confidence: 0.95,
    });
  }

  if (opts.activePill === 'extract' || /\bextract\s+(?:all\s+)?(?:the\s+)?[a-z0-9\s]+|\bfind all\b.*\bin\s+this\b/i.test(low)) {
    return requestIntentSchema.parse({
      intent: 'extract_information',
      requestedAction: 'Extract structured facts from text or attachment',
      existingDocumentAction: activeDoc ? 'continue_existing' : 'unclear',
      knownInformation: known,
      missingCriticalInformation: [],
      needsClarification: false,
      confidence: 0.93,
    });
  }

  if (opts.activePill === 'translate' || /\btranslate\b.*\b(?:to|into)\s+[a-z]+\b/i.test(low)) {
    return requestIntentSchema.parse({
      intent: 'translate',
      language: typeof known.target_language === 'string' ? known.target_language : undefined,
      requestedAction: `Translate content${known.target_language ? ` into ${known.target_language}` : ''}`,
      existingDocumentAction: activeDoc ? 'modify_existing' : 'unclear',
      knownInformation: known,
      missingCriticalInformation: known.target_language ? [] : ['target_language'],
      needsClarification: !known.target_language,
      clarificationQuestion: !known.target_language ? 'Which language would you like me to translate this into?' : undefined,
      confidence: 0.94,
    });
  }

  if (opts.activePill === 'clean' || /\b(clean\s*(?:&|and)?\s*format|fix\s+(?:grammar|formatting|spacing)|proofread)\b/i.test(low)) {
    return requestIntentSchema.parse({
      intent: 'format_content',
      requestedAction: 'Clean, proofread, and format text',
      existingDocumentAction: activeDoc ? 'modify_existing' : 'unclear',
      knownInformation: known,
      missingCriticalInformation: [],
      needsClarification: false,
      confidence: 0.92,
    });
  }

  // Check if the message is modifying the currently active document (Rule B)
  const isEditCue = /\b(make (?:this|it)|more formal|less formal|more professional|shorter|concise|longer|add a paragraph|add urgency|change (?:the )?recipient|remove (?:the )?recipient|add my name|remove (?:the )?(?:section|address|field)|update (?:this|the) (?:letter|document)|rewrite (?:this|the) (?:letter|document))\b/i.test(low);
  const newDomain = detectDomainIntent(raw);

  if (isEditCue && !newDomain.documentType) {
    if (activeDoc) {
      return requestIntentSchema.parse({
        intent: 'edit_document',
        documentType: activeDoc.documentType,
        artifactType: 'existing_document',
        purpose: activeDoc.purpose || 'Modify active document',
        recipient: typeof known.recipient === 'string' ? known.recipient : (activeDoc.recipient || null),
        tone: /\bformal|professional\b/i.test(low) ? 'formal' : undefined,
        requestedAction: raw,
        existingDocumentAction: 'modify_existing',
        targetDocumentTitle: activeDoc.title,
        knownInformation: known,
        missingCriticalInformation: [],
        needsClarification: false,
        confidence: 0.93,
      });
    }
    return requestIntentSchema.parse({
      intent: 'edit_document',
      requestedAction: raw,
      existingDocumentAction: 'unclear',
      knownInformation: known,
      missingCriticalInformation: ['active_document'],
      needsClarification: true,
      clarificationQuestion: 'There is no active document open right now. Tell me what document you would like to create or edit.',
      confidence: 0.85,
    });
  }

  // Document creation request (Rule B: never hijack active unrelated document!)
  if (newDomain.needsClarification) {
    return requestIntentSchema.parse({
      intent: 'create_document',
      documentFamily: newDomain.documentFamily || 'flow_document',
      artifactType: newDomain.artifactType || 'document',
      documentType: newDomain.documentType,
      purpose: newDomain.purpose ?? null,
      recipient: newDomain.recipient ?? null,
      tone: newDomain.tone || 'formal',
      requestedAction: 'Clarify document purpose before drafting',
      existingDocumentAction: 'create_new',
      sourceText: raw,
      knownInformation: known,
      missingCriticalInformation: newDomain.missing || ['purpose'],
      needsClarification: true,
      clarificationQuestion: newDomain.clarificationQuestion,
      confidence: 0.91,
    });
  }

  if (newDomain.documentType) {
    // Compare with activeDoc: if activeDoc has a different documentType/purpose, strictly 'create_new'
    return requestIntentSchema.parse({
      intent: 'create_document',
      documentFamily: newDomain.documentFamily || 'flow_document',
      artifactType: newDomain.artifactType || 'document',
      documentType: newDomain.documentType,
      purpose: newDomain.purpose || raw,
      recipient: newDomain.recipient ?? null,
      tone: newDomain.tone || 'formal',
      requestedAction: `Create ${newDomain.documentType.replace(/_/g, ' ')}`,
      existingDocumentAction: 'create_new',
      knownInformation: known,
      missingCriticalInformation: newDomain.missing || [],
      needsClarification: false,
      confidence: 0.94,
    });
  }

  // Ultra-short vague input (e.g., "letter", "help", "ok", "doc")
  if (raw.split(/\s+/).length <= 2 && /\b(letter|doc|document|form|write|draft)\b/i.test(low)) {
    return requestIntentSchema.parse({
      intent: 'create_document',
      artifactType: 'document',
      purpose: null,
      recipient: null,
      requestedAction: 'Clarify brief document request',
      existingDocumentAction: activeDoc ? 'unclear' : 'create_new',
      knownInformation: known,
      missingCriticalInformation: ['document_type', 'purpose'],
      needsClarification: true,
      clarificationQuestion: 'What kind of document or letter would you like to create, and who is it for?',
      confidence: 0.85,
    });
  }

  // General chat fallback
  return requestIntentSchema.parse({
    intent: 'general_chat',
    requestedAction: raw,
    existingDocumentAction: activeDoc ? 'unclear' : 'create_new',
    knownInformation: known,
    missingCriticalInformation: [],
    needsClarification: false,
    confidence: 0.72,
  });
}

/** Suggest a document creation tile above chat when the user mentions a report/plan/memo/etc. without explicitly asking to create a document. */
export function suggestDocumentCandidate(prompt: string): { title: string; prompt: string; kind: string } | null {
  const s = String(prompt || '').trim();
  if (s.length < 6) return null;
  const low = s.toLowerCase();
  const explicitDoc = /\b(?:create|make|generate|prepare|build|draft|write|start|open)\s+(?:me\s+)?(?:a|an|the|new)?\s*(?:[\w-]+\s+){0,3}(?:document|doc|pdf|template)\b/i.test(low);
  if (explicitDoc) return null;
  const domain = detectDomainIntent(s);
  if (domain.documentType || domain.needsClarification) return null;
  const match = /\b(report|proposal|memo|memorandum|policy|brief|summary|checklist|plan|minutes|guide|handover|sop|agreement|contract)\b/i.exec(low);
  if (!match) return null;
  const title = customDocTitleFromPrompt(s);
  if (!title || /^custom\s+document$/i.test(title)) return null;
  return { title, prompt: s, kind: match[1].toLowerCase() };
}

function fieldVal(known: Record<string, unknown>, key: string): string | number | boolean | undefined {
  return sanitizeKnown(known[key]);
}

function placeholderToken(label: string, val: unknown): string {
  const s = val == null ? '' : String(val).trim();
  if (s) return s;
  return `[${label}]`;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Generate a tailored, non-hardcoded DocumentDefinition strictly from RequestIntent. */
export function generateDocumentDefinition(intent: RequestIntent): DocumentDefinition {
  const known = intent.knownInformation || {};
  const dt = intent.documentType || 'custom_formal_letter';

  if (dt === 'railway_parcel_authorisation') {
    const senderName = fieldVal(known, 'sender_name');
    const senderAddress = fieldVal(known, 'sender_address');
    const station = fieldVal(known, 'railway_station');
    const authPerson = fieldVal(known, 'authorised_person');
    const relationship = fieldVal(known, 'relationship');
    const itemDesc = fieldVal(known, 'item_description');
    const consignmentNo = fieldVal(known, 'consignment_number');
    const recipient = String(intent.recipient || 'The Station Master / Parcel Office');
    const date = fieldVal(known, 'letter_date') || todayIso();

    const fields: DocumentField[] = [
      { id: 'sender_name', label: 'Sender name', type: 'text', required: true, value: senderName, placeholder: 'Your full name', group: 'Sender' },
      { id: 'sender_address', label: 'Sender address', type: 'textarea', required: false, value: senderAddress, placeholder: 'Your address & phone number', group: 'Sender' },
      { id: 'letter_date', label: 'Date', type: 'date', required: true, value: date, group: 'Sender' },
      { id: 'recipient', label: 'Addressed to', type: 'text', required: true, value: recipient, placeholder: 'Station Master / Parcel Superintendent', group: 'Railway Office' },
      { id: 'railway_station', label: 'Railway station', type: 'text', required: true, value: station, placeholder: 'e.g. Ahmedabad Railway Station', group: 'Railway Office' },
      { id: 'authorised_person', label: 'Authorised person\'s name', type: 'text', required: true, value: authPerson, placeholder: 'Full name as on government ID', group: 'Authorisation & Item' },
      { id: 'relationship', label: 'Relationship', type: 'text', required: false, value: relationship, placeholder: 'e.g. Brother', group: 'Authorisation & Item' },
      { id: 'item_description', label: 'Parcel / vehicle details', type: 'text', required: true, value: itemDesc, placeholder: 'e.g. Motorcycle (make, registration no.) or parcel', group: 'Authorisation & Item' },
      { id: 'has_consignment', label: 'I have a consignment / RR number', type: 'checkbox', required: false, value: Boolean(consignmentNo), group: 'Authorisation & Item' },
      {
        id: 'consignment_number',
        label: 'Consignment / RR number',
        type: 'text',
        required: false,
        value: consignmentNo,
        placeholder: 'Railway Receipt / Parcel Waybill number',
        group: 'Authorisation & Item',
        visibleWhen: { fieldId: 'has_consignment', equals: true },
      },
      { id: 'requested_action', label: 'Requested action', type: 'text', required: true, value: fieldVal(known, 'requested_action') || 'Release and hand over the parcel/vehicle upon ID verification', group: 'Authorisation & Item' },
      { id: 'additional_instructions', label: 'Additional instructions', type: 'textarea', required: false, value: fieldVal(known, 'additional_instructions'), placeholder: 'ID proof details, collection window, etc.', group: 'Authorisation & Item' },
    ];

    const v = {
      sender_name: placeholderToken('Sender Name', senderName),
      sender_address: senderAddress ? String(senderAddress) : '[Sender Address & Contact]',
      letter_date: String(date),
      recipient: placeholderToken('Recipient', recipient),
      railway_station: placeholderToken('Railway Station', station),
      authorised_person: placeholderToken('Authorised Person Name', authPerson),
      relationship: relationship ? String(relationship) : '[Relationship]',
      item_description: placeholderToken('Parcel / Vehicle Details', itemDesc),
      consignment_number: consignmentNo ? ` under Consignment / RR No. ${consignmentNo}` : '',
      requested_action: String(fields.find((f) => f.id === 'requested_action')?.value || 'release the consignment upon ID verification'),
      additional_instructions: fieldVal(known, 'additional_instructions') ? `\n\n${String(fieldVal(known, 'additional_instructions'))}` : '',
    };

    const sections = [
      { id: 'header', heading: 'Subject', bodyTemplate: `Authorisation to Collect ${v.item_description} from ${v.railway_station}` },
      { id: 'recipient', heading: 'To', bodyTemplate: `${v.recipient}\n${v.railway_station}\nDate: ${v.letter_date}` },
      {
        id: 'body',
        heading: 'Letter body',
        bodyTemplate:
          `Dear Sir/Madam,\n\n`
          + `I, ${v.sender_name}, hereby authorise ${v.authorised_person} (${v.relationship}) to collect my ${v.item_description}${v.consignment_number} arriving at ${v.railway_station} on my behalf.\n\n`
          + `Kindly ${v.requested_action.charAt(0).toLowerCase() + v.requested_action.slice(1)}. The authorised bearer is carrying valid government-issued photo identification and a copy of the booking receipt.${v.additional_instructions}\n\n`
          + `Thank you for your assistance.\n\nYours faithfully,\n${v.sender_name}\n${v.sender_address}`,
      },
    ];
    return documentDefinitionSchema.parse({
      title: 'Railway Parcel Authorisation Letter',
      documentType: dt,
      artifactType: 'authorisation_letter',
      purpose: intent.purpose || 'Authorise collection of parcel/vehicle at railway station',
      recipient,
      tone: 'formal',
      hideBrandHeader: true,
      fields,
      sections,
      body: sections.map((s) => (s.id === 'body' ? s.bodyTemplate : `${s.heading}: ${s.bodyTemplate}`)).join('\n\n'),
      missingCriticalInformation: fields.filter((f) => f.required && (f.value == null || f.value === '')).map((f) => f.id),
    });
  }

  if (dt === 'railway_complaint') {
    const recipient = String(intent.recipient || 'The Station Master / Divisional Railway Manager');
    const date = fieldVal(known, 'letter_date') || todayIso();
    const fields: DocumentField[] = [
      { id: 'sender_name', label: 'Complainant name', type: 'text', required: true, value: fieldVal(known, 'sender_name'), placeholder: 'Your full name', group: 'Complainant' },
      { id: 'contact_details', label: 'Contact details', type: 'text', required: false, value: fieldVal(known, 'contact_details'), placeholder: 'Phone or email', group: 'Complainant' },
      { id: 'letter_date', label: 'Letter date', type: 'date', required: true, value: date, group: 'Complainant' },
      { id: 'railway_station', label: 'Railway station or zone', type: 'text', required: true, value: fieldVal(known, 'railway_station'), placeholder: 'Station name or railway division', group: 'Complaint Details' },
      { id: 'complaint_subject', label: 'Complaint subject', type: 'text', required: true, value: fieldVal(known, 'complaint_subject'), placeholder: 'Brief summary of the grievance', group: 'Complaint Details' },
      { id: 'incident_date', label: 'Incident / journey date', type: 'date', required: true, value: fieldVal(known, 'incident_date'), group: 'Complaint Details' },
      { id: 'ticket_pnr', label: 'PNR or ticket number', type: 'text', required: false, value: fieldVal(known, 'ticket_pnr'), placeholder: 'Optional 10-digit PNR or ticket reference', group: 'Complaint Details' },
      { id: 'incident_description', label: 'Incident description', type: 'textarea', required: true, value: fieldVal(known, 'incident_description'), placeholder: 'Describe what happened clearly and factually', group: 'Complaint Details' },
      { id: 'expected_resolution', label: 'Expected resolution', type: 'textarea', required: true, value: fieldVal(known, 'expected_resolution'), placeholder: 'Refund, investigation, repair, or corrective action requested', group: 'Complaint Details' },
    ];
    const pnr = fieldVal(known, 'ticket_pnr') ? ` (PNR / Ticket No.: ${fieldVal(known, 'ticket_pnr')})` : '';
    const sections = [
      { id: 'header', heading: 'Subject', bodyTemplate: `Formal Complaint: ${placeholderToken('Complaint Subject', fieldVal(known, 'complaint_subject'))}` },
      { id: 'recipient', heading: 'To', bodyTemplate: `${recipient}\n${placeholderToken('Railway Station / Zone', fieldVal(known, 'railway_station'))}\nDate: ${date}` },
      {
        id: 'body',
        heading: 'Letter body',
        bodyTemplate:
          `Dear Sir/Madam,\n\n`
          + `I am writing to formally report an issue encountered on ${placeholderToken('Incident Date', fieldVal(known, 'incident_date'))} at ${placeholderToken('Railway Station / Zone', fieldVal(known, 'railway_station'))}${pnr}.\n\n`
          + `${placeholderToken('Incident Description', fieldVal(known, 'incident_description'))}\n\n`
          + `Requested Resolution: ${placeholderToken('Expected Resolution', fieldVal(known, 'expected_resolution'))}\n\n`
          + `I request you to look into this matter and provide a timely update.\n\n`
          + `Yours faithfully,\n${placeholderToken('Complainant Name', fieldVal(known, 'sender_name'))}\n${fieldVal(known, 'contact_details') ? String(fieldVal(known, 'contact_details')) : '[Contact Details]'}`,
      },
    ];
    return documentDefinitionSchema.parse({
      title: 'Railway Complaint Letter',
      documentType: dt,
      artifactType: 'complaint_letter',
      purpose: intent.purpose || 'Formal railway complaint',
      recipient,
      tone: 'formal',
      hideBrandHeader: true,
      fields,
      sections,
      body: sections.map((s) => (s.id === 'body' ? s.bodyTemplate : `${s.heading}: ${s.bodyTemplate}`)).join('\n\n'),
      missingCriticalInformation: fields.filter((f) => f.required && (f.value == null || f.value === '')).map((f) => f.id),
    });
  }

  if (dt === 'student_visa_cover_letter') {
    const recipient = String(intent.recipient || 'The Visa Officer');
    const fields: DocumentField[] = [
      { id: 'applicant_name', label: 'Applicant name', type: 'text', required: true, value: fieldVal(known, 'applicant_name') || fieldVal(known, 'sender_name'), placeholder: 'Full name as on passport', group: 'Applicant' },
      { id: 'passport_number', label: 'Passport number', type: 'text', required: false, value: fieldVal(known, 'passport_number'), placeholder: 'Optional', group: 'Applicant' },
      { id: 'destination_country', label: 'Destination country', type: 'text', required: true, value: fieldVal(known, 'destination_country'), placeholder: 'e.g. United Kingdom', group: 'Study Plan' },
      { id: 'institution', label: 'Institution / University', type: 'text', required: true, value: fieldVal(known, 'institution'), placeholder: 'University or college name', group: 'Study Plan' },
      { id: 'programme', label: 'Programme / Course', type: 'text', required: true, value: fieldVal(known, 'programme'), placeholder: 'Degree or course title', group: 'Study Plan' },
      { id: 'intake_date', label: 'Intake date', type: 'date', required: true, value: fieldVal(known, 'intake_date'), group: 'Study Plan' },
      { id: 'funding_details', label: 'Funding information', type: 'textarea', required: true, value: fieldVal(known, 'funding_details'), placeholder: 'Tuition & living expenses funding source', group: 'Financials' },
      { id: 'supporting_details', label: 'Supporting details & post-study plans', type: 'textarea', required: false, value: fieldVal(known, 'supporting_details'), placeholder: 'Academic background, home ties, career plans', group: 'Financials' },
    ];
    const sections = [
      { id: 'header', heading: 'Subject', bodyTemplate: `Cover Letter for Student Visa Application — ${placeholderToken('Programme', fieldVal(known, 'programme'))}` },
      { id: 'recipient', heading: 'To', bodyTemplate: `${recipient}\nEmbassy / High Commission of ${placeholderToken('Destination Country', fieldVal(known, 'destination_country'))}` },
      {
        id: 'body',
        heading: 'Letter body',
        bodyTemplate:
          `Dear Visa Officer,\n\n`
          + `I, ${placeholderToken('Applicant Name', fieldVal(known, 'applicant_name') || fieldVal(known, 'sender_name'))}, submit this cover letter in support of my Student Visa application to pursue ${placeholderToken('Programme', fieldVal(known, 'programme'))} at ${placeholderToken('Institution', fieldVal(known, 'institution'))} in ${placeholderToken('Destination Country', fieldVal(known, 'destination_country'))}, commencing on ${placeholderToken('Intake Date', fieldVal(known, 'intake_date'))}.\n\n`
          + `Financial Arrangements: ${placeholderToken('Funding Details', fieldVal(known, 'funding_details'))}\n\n`
          + `${fieldVal(known, 'supporting_details') ? `${String(fieldVal(known, 'supporting_details'))}\n\n` : ''}`
          + `I appreciate your consideration of my application.\n\nSincerely,\n${placeholderToken('Applicant Name', fieldVal(known, 'applicant_name') || fieldVal(known, 'sender_name'))}`,
      },
    ];
    return documentDefinitionSchema.parse({
      title: 'Student Visa Cover Letter',
      documentType: dt,
      artifactType: 'cover_letter',
      purpose: 'Student visa cover letter',
      recipient,
      tone: 'formal',
      hideBrandHeader: true,
      fields,
      sections,
      body: sections.map((s) => (s.id === 'body' ? s.bodyTemplate : `${s.heading}: ${s.bodyTemplate}`)).join('\n\n'),
      missingCriticalInformation: fields.filter((f) => f.required && (f.value == null || f.value === '')).map((f) => f.id),
    });
  }

  if (dt === 'school_leave_request') {
    const recipient = String(intent.recipient || 'The Principal');
    const date = fieldVal(known, 'letter_date') || todayIso();
    const fields: DocumentField[] = [
      { id: 'student_name', label: 'Student name', type: 'text', required: true, value: fieldVal(known, 'student_name') || fieldVal(known, 'sender_name'), placeholder: 'Full name of student', group: 'Student' },
      { id: 'class_grade', label: 'Class / Grade & Roll No.', type: 'text', required: true, value: fieldVal(known, 'class_grade'), placeholder: 'e.g. Grade 9-B, Roll No. 14', group: 'Student' },
      { id: 'school_name', label: 'School / Institution name', type: 'text', required: true, value: fieldVal(known, 'school_name'), placeholder: 'Name of school', group: 'School' },
      { id: 'recipient', label: 'Addressed to', type: 'text', required: true, value: recipient, group: 'School' },
      { id: 'letter_date', label: 'Letter date', type: 'date', required: true, value: date, group: 'Leave Dates' },
      { id: 'leave_start_date', label: 'Leave start date', type: 'date', required: true, value: fieldVal(known, 'leave_start_date'), group: 'Leave Dates' },
      { id: 'leave_end_date', label: 'Leave end date', type: 'date', required: true, value: fieldVal(known, 'leave_end_date'), group: 'Leave Dates' },
      { id: 'leave_reason', label: 'Reason for leave', type: 'textarea', required: true, value: fieldVal(known, 'leave_reason'), placeholder: 'Reason for absence', group: 'Leave Dates' },
      { id: 'guardian_name', label: 'Parent / Guardian name (if applicable)', type: 'text', required: false, value: fieldVal(known, 'guardian_name'), placeholder: 'Optional', group: 'Student' },
    ];
    const sections = [
      { id: 'header', heading: 'Subject', bodyTemplate: `Application for Leave of Absence (${placeholderToken('Leave Start Date', fieldVal(known, 'leave_start_date'))} to ${placeholderToken('Leave End Date', fieldVal(known, 'leave_end_date'))})` },
      { id: 'recipient', heading: 'To', bodyTemplate: `${recipient}\n${placeholderToken('School Name', fieldVal(known, 'school_name'))}\nDate: ${date}` },
      {
        id: 'body',
        heading: 'Letter body',
        bodyTemplate:
          `Respected Sir/Madam,\n\n`
          + `I am ${placeholderToken('Student Name', fieldVal(known, 'student_name') || fieldVal(known, 'sender_name'))}, a student of ${placeholderToken('Class / Grade', fieldVal(known, 'class_grade'))}. I respectfully request leave from ${placeholderToken('Leave Start Date', fieldVal(known, 'leave_start_date'))} to ${placeholderToken('Leave End Date', fieldVal(known, 'leave_end_date'))} due to ${placeholderToken('Reason for Leave', fieldVal(known, 'leave_reason'))}.\n\n`
          + `I will make sure to catch up on all missed lessons and assignments upon returning.\n\n`
          + `Thank you for your consideration.\n\nYours obediently,\n${placeholderToken('Student Name', fieldVal(known, 'student_name') || fieldVal(known, 'sender_name'))}`,
      },
    ];
    return documentDefinitionSchema.parse({
      title: 'School Leave Request Letter',
      documentType: dt,
      artifactType: 'leave_letter',
      purpose: 'Request leave of absence from school principal',
      recipient,
      tone: 'formal',
      hideBrandHeader: true,
      fields,
      sections,
      body: sections.map((s) => (s.id === 'body' ? s.bodyTemplate : `${s.heading}: ${s.bodyTemplate}`)).join('\n\n'),
      missingCriticalInformation: fields.filter((f) => f.required && (f.value == null || f.value === '')).map((f) => f.id),
    });
  }

  if (dt === 'job_reference_letter') {
    const recipient = String(intent.recipient || 'To Whom It May Concern');
    const date = fieldVal(known, 'letter_date') || todayIso();
    const fields: DocumentField[] = [
      { id: 'referee_name', label: 'Referee name', type: 'text', required: true, value: fieldVal(known, 'referee_name') || fieldVal(known, 'sender_name'), placeholder: 'Your full name', group: 'Referee' },
      { id: 'referee_title', label: 'Referee title & organisation', type: 'text', required: true, value: fieldVal(known, 'referee_title'), placeholder: 'e.g. Engineering Manager, Acme Ltd', group: 'Referee' },
      { id: 'letter_date', label: 'Letter date', type: 'date', required: true, value: date, group: 'Referee' },
      { id: 'candidate_name', label: 'Candidate name', type: 'text', required: true, value: fieldVal(known, 'candidate_name'), placeholder: 'Full name of candidate', group: 'Candidate' },
      { id: 'candidate_role', label: 'Candidate role', type: 'text', required: true, value: fieldVal(known, 'candidate_role'), placeholder: 'Role held by candidate', group: 'Candidate' },
      { id: 'employment_period', label: 'Employment period', type: 'text', required: true, value: fieldVal(known, 'employment_period'), placeholder: 'e.g. Jan 2022 – Dec 2025', group: 'Candidate' },
      { id: 'key_achievements', label: 'Key strengths & achievements', type: 'textarea', required: true, value: fieldVal(known, 'key_achievements'), placeholder: 'Specific skills, reliability, impact', group: 'Endorsement' },
    ];
    const sections = [
      { id: 'header', heading: 'Subject', bodyTemplate: `Employment Reference for ${placeholderToken('Candidate Name', fieldVal(known, 'candidate_name'))}` },
      { id: 'recipient', heading: 'To', bodyTemplate: `${recipient}\nDate: ${date}` },
      {
        id: 'body',
        heading: 'Letter body',
        bodyTemplate:
          `Dear Hiring Manager,\n\n`
          + `I am pleased to provide an employment reference for ${placeholderToken('Candidate Name', fieldVal(known, 'candidate_name'))}, who worked with me as ${placeholderToken('Candidate Role', fieldVal(known, 'candidate_role'))} during ${placeholderToken('Employment Period', fieldVal(known, 'employment_period'))}.\n\n`
          + `${placeholderToken('Key Strengths & Achievements', fieldVal(known, 'key_achievements'))}\n\n`
          + `I recommend ${placeholderToken('Candidate Name', fieldVal(known, 'candidate_name'))} without hesitation and would be happy to answer any further questions.\n\n`
          + `Sincerely,\n${placeholderToken('Referee Name', fieldVal(known, 'referee_name') || fieldVal(known, 'sender_name'))}\n${placeholderToken('Referee Title & Organisation', fieldVal(known, 'referee_title'))}`,
      },
    ];
    return documentDefinitionSchema.parse({
      title: 'Job Reference Letter',
      documentType: dt,
      artifactType: 'reference_letter',
      purpose: 'Employment reference letter',
      recipient,
      tone: 'professional',
      hideBrandHeader: true,
      fields,
      sections,
      body: sections.map((s) => (s.id === 'body' ? s.bodyTemplate : `${s.heading}: ${s.bodyTemplate}`)).join('\n\n'),
      missingCriticalInformation: fields.filter((f) => f.required && (f.value == null || f.value === '')).map((f) => f.id),
    });
  }

  if (dt === 'academic_marksheet') {
    const date = fieldVal(known, 'issue_date') || todayIso();
    const fields: DocumentField[] = [
      { id: 'institution', label: 'Institution name', type: 'text', required: true, value: fieldVal(known, 'institution'), placeholder: 'School, college, or university', group: 'Institution' },
      { id: 'exam_title', label: 'Examination title', type: 'text', required: true, value: fieldVal(known, 'exam_title') || 'Statement of Marks', group: 'Institution' },
      { id: 'student_name', label: 'Student name', type: 'text', required: true, value: fieldVal(known, 'student_name'), placeholder: 'Candidate full name', group: 'Candidate' },
      { id: 'student_id', label: 'Roll number / ID', type: 'text', required: true, value: fieldVal(known, 'student_id'), placeholder: 'Roll or registration ID', group: 'Candidate' },
      { id: 'programme', label: 'Course / programme', type: 'text', required: true, value: fieldVal(known, 'programme'), placeholder: 'Degree or class', group: 'Candidate' },
      { id: 'academic_year', label: 'Academic year', type: 'text', required: false, value: fieldVal(known, 'academic_year'), placeholder: 'e.g. 2025–2026', group: 'Candidate' },
      { id: 'semester', label: 'Semester / term', type: 'text', required: false, value: fieldVal(known, 'semester'), placeholder: 'e.g. Semester IV', group: 'Candidate' },
      { id: 'issue_date', label: 'Date of issue', type: 'date', required: true, value: date, group: 'Issue' },
    ];
    const sections = [
      { id: 'header', heading: 'Marksheet', bodyTemplate: `${placeholderToken('Institution Name', fieldVal(known, 'institution'))} — ${String(fields[1].value)}` },
      { id: 'body', heading: 'Student Record', bodyTemplate: `Candidate: ${placeholderToken('Student Name', fieldVal(known, 'student_name'))} (${placeholderToken('Roll Number', fieldVal(known, 'student_id'))})` },
    ];
    return documentDefinitionSchema.parse({
      title: 'Academic Marksheet',
      documentType: dt,
      artifactType: 'academic_record',
      purpose: intent.purpose || 'Academic marksheet',
      recipient: null,
      tone: 'formal',
      hideBrandHeader: true,
      fields,
      sections,
      body: sections.map((s) => s.bodyTemplate).join('\n\n'),
      missingCriticalInformation: fields.filter((f) => f.required && (f.value == null || f.value === '')).map((f) => f.id),
    });
  }

  if (dt === 'identity_card') {
    const fields: DocumentField[] = [
      { id: 'organisation', label: 'Organisation name', type: 'text', required: true, value: fieldVal(known, 'organisation'), placeholder: 'Company, school, or host', group: 'Organisation' },
      { id: 'person_name', label: 'Cardholder name', type: 'text', required: true, value: fieldVal(known, 'person_name') || fieldVal(known, 'sender_name'), placeholder: 'Full name', group: 'Cardholder' },
      { id: 'designation', label: 'Designation / role', type: 'text', required: true, value: fieldVal(known, 'designation'), placeholder: 'Title or student status', group: 'Cardholder' },
      { id: 'id_number', label: 'ID number', type: 'text', required: true, value: fieldVal(known, 'id_number'), placeholder: 'Employee or student ID', group: 'Cardholder' },
      { id: 'department', label: 'Department', type: 'text', required: false, value: fieldVal(known, 'department'), placeholder: 'Optional', group: 'Cardholder' },
      { id: 'valid_from', label: 'Valid from', type: 'date', required: false, value: fieldVal(known, 'valid_from') || todayIso(), group: 'Validity & Contact' },
      { id: 'valid_until', label: 'Valid until', type: 'date', required: false, value: fieldVal(known, 'valid_until'), group: 'Validity & Contact' },
      { id: 'contact', label: 'Contact number / email', type: 'text', required: false, value: fieldVal(known, 'contact'), group: 'Validity & Contact' },
      { id: 'emergency_contact', label: 'Emergency contact (back)', type: 'text', required: false, value: fieldVal(known, 'emergency_contact'), group: 'Validity & Contact' },
    ];
    const sections = [
      { id: 'header', heading: 'Identity Card', bodyTemplate: `${placeholderToken('Organisation Name', fieldVal(known, 'organisation'))}` },
      { id: 'body', heading: 'Cardholder', bodyTemplate: `${placeholderToken('Cardholder Name', fieldVal(known, 'person_name'))} — ${placeholderToken('Designation', fieldVal(known, 'designation'))}` },
    ];
    return documentDefinitionSchema.parse({
      title: 'Identity Card',
      documentType: dt,
      artifactType: 'identity_card',
      purpose: intent.purpose || 'Identity card',
      recipient: null,
      tone: 'professional',
      hideBrandHeader: true,
      fields,
      sections,
      body: sections.map((s) => s.bodyTemplate).join('\n\n'),
      missingCriticalInformation: fields.filter((f) => f.required && (f.value == null || f.value === '')).map((f) => f.id),
    });
  }

  if (dt === 'degree_certificate' || dt === 'bonafide_certificate' || dt === 'experience_certificate' || dt === 'award_certificate') {
    const date = fieldVal(known, 'issue_date') || todayIso();
    const certTitle = dt === 'degree_certificate' ? 'Degree Certificate'
      : dt === 'bonafide_certificate' ? 'Bonafide Certificate'
      : dt === 'experience_certificate' ? 'Experience Certificate'
      : 'Certificate of Achievement';
    const fields: DocumentField[] = [
      { id: 'issuing_authority', label: 'Issuing organisation / university', type: 'text', required: true, value: fieldVal(known, 'issuing_authority'), placeholder: 'University, school, or company', group: 'Issuing Authority' },
      { id: 'certificate_title', label: 'Certificate heading', type: 'text', required: true, value: certTitle, group: 'Issuing Authority' },
      { id: 'recipient_name', label: 'Recipient name', type: 'text', required: true, value: fieldVal(known, 'recipient_name'), placeholder: 'Full name on certificate', group: 'Award Details' },
      { id: 'qualification', label: 'Qualification / award / role', type: 'text', required: true, value: fieldVal(known, 'qualification'), placeholder: 'Degree, honour, or role held', group: 'Award Details' },
      { id: 'statement', label: 'Award statement', type: 'textarea', required: true, value: fieldVal(known, 'statement') || `In recognition of successfully fulfilling all requirements for ${placeholderToken('Qualification / Award', fieldVal(known, 'qualification'))}.`, group: 'Award Details' },
      { id: 'completion_date', label: 'Completion date', type: 'date', required: false, value: fieldVal(known, 'completion_date'), group: 'Sign-off' },
      { id: 'issue_date', label: 'Issue date', type: 'date', required: true, value: date, group: 'Sign-off' },
      { id: 'reference_number', label: 'Certificate ref. number', type: 'text', required: false, value: fieldVal(known, 'reference_number'), group: 'Sign-off' },
      { id: 'signatory_name', label: 'Signatory name', type: 'text', required: false, value: fieldVal(known, 'signatory_name'), group: 'Sign-off' },
    ];
    const sections = [
      { id: 'header', heading: certTitle, bodyTemplate: certTitle },
      { id: 'body', heading: 'Award', bodyTemplate: String(fields.find((f) => f.id === 'statement')?.value || '') },
    ];
    return documentDefinitionSchema.parse({
      title: certTitle,
      documentType: dt,
      artifactType: 'certificate',
      purpose: intent.purpose || certTitle,
      recipient: null,
      tone: 'formal',
      hideBrandHeader: true,
      fields,
      sections,
      body: String(fields.find((f) => f.id === 'statement')?.value || ''),
      missingCriticalInformation: fields.filter((f) => f.required && (f.value == null || f.value === '')).map((f) => f.id),
    });
  }

  if (dt === 'invoice') {
    const issueDate = fieldVal(known, 'issue_date') || todayIso();
    const fields: DocumentField[] = [
      { id: 'customer_name', label: 'Customer name', type: 'text', required: true, value: fieldVal(known, 'customer_name'), placeholder: 'Client or company name', group: 'Bill To' },
      { id: 'customer_email', label: 'Customer email', type: 'text', required: false, value: fieldVal(known, 'customer_email'), placeholder: 'billing@customer.com', group: 'Bill To' },
      { id: 'invoice_number', label: 'Invoice number', type: 'text', required: true, value: fieldVal(known, 'invoice_number') || 'INV-001', group: 'Invoice Metadata' },
      { id: 'issue_date', label: 'Issue date', type: 'date', required: true, value: issueDate, group: 'Invoice Metadata' },
      { id: 'due_date', label: 'Due date', type: 'date', required: false, value: fieldVal(known, 'due_date'), group: 'Invoice Metadata' },
      {
        id: 'currency',
        label: 'Currency',
        type: 'select',
        required: true,
        value: String(fieldVal(known, 'currency') || 'INR'),
        options: [
          { label: 'INR (₹)', value: 'INR' },
          { label: 'USD ($)', value: 'USD' },
          { label: 'EUR (€)', value: 'EUR' },
          { label: 'GBP (£)', value: 'GBP' },
        ],
        group: 'Invoice Metadata',
      },
      { id: 'line_items', label: 'Line items (Description | Qty | Unit Price)', type: 'textarea', required: true, value: fieldVal(known, 'line_items'), placeholder: 'Consulting services | 1 | 1000', group: 'Items & Tax' },
      { id: 'tax_rate', label: 'Tax rate (%)', type: 'number', required: false, value: Number(fieldVal(known, 'tax_rate') ?? 0), group: 'Items & Tax' },
      { id: 'notes', label: 'Payment instructions / notes', type: 'textarea', required: false, value: fieldVal(known, 'notes'), placeholder: 'Bank transfer details or payment terms', group: 'Items & Tax' },
    ];
    const sections = [
      { id: 'header', heading: 'Invoice', bodyTemplate: `Invoice ${String(fields[2].value)} — Bill To: ${placeholderToken('Customer Name', fieldVal(known, 'customer_name'))}` },
      { id: 'details', heading: 'Dates & Currency', bodyTemplate: `Issue Date: ${issueDate} · Currency: ${String(fields[5].value)}` },
      { id: 'items', heading: 'Line Items', bodyTemplate: placeholderToken('Line Items', fieldVal(known, 'line_items')) },
    ];
    return documentDefinitionSchema.parse({
      title: `Invoice — ${fieldVal(known, 'customer_name') || 'Draft'}`,
      documentType: 'invoice',
      artifactType: 'invoice',
      purpose: 'Customer invoice',
      recipient: fieldVal(known, 'customer_name') ? String(fieldVal(known, 'customer_name')) : 'Customer',
      tone: 'professional',
      hideBrandHeader: false,
      fields,
      sections,
      body: sections.map((s) => `${s.heading}: ${s.bodyTemplate}`).join('\n\n'),
      missingCriticalInformation: fields.filter((f) => f.required && (f.value == null || f.value === '')).map((f) => f.id),
    });
  }

  if (dt === 'event_invitation') {
    const eventTitle = fieldVal(known, 'event_title');
    const hostName = fieldVal(known, 'host_name');
    const invitees = fieldVal(known, 'invitees');
    const guestCount = fieldVal(known, 'guest_count');
    const eventDate = fieldVal(known, 'letter_date') || todayIso();
    const eventTime = fieldVal(known, 'event_time');
    const venue = fieldVal(known, 'venue');
    const rsvp = fieldVal(known, 'rsvp_details');
    const subjectVal = eventTitle ? `You're Invited: ${String(eventTitle)}` : 'Invitation';
    const messageVal = fieldVal(known, 'message')
      || `You are warmly invited to join us${eventTitle ? ` for ${String(eventTitle)}` : ''} on ${eventDate}${eventTime ? ` at ${String(eventTime)}` : ''}${venue ? ` at ${String(venue)}` : ''}. We look forward to celebrating with you.`;

    const fields: DocumentField[] = [
      { id: 'event_title', label: 'Event / occasion title', type: 'text', required: true, value: eventTitle, placeholder: 'e.g. Annual Dinner, Birthday Celebration', group: 'Event Details' },
      { id: 'host_name', label: 'Host / organiser name', type: 'text', required: true, value: hostName, placeholder: 'Your name or organisation', group: 'Host & Guests' },
      { id: 'invitees', label: 'Invited guests', type: 'textarea', required: true, value: invitees, placeholder: 'Guest names or group (or list 10 guest names)', group: 'Host & Guests' },
      { id: 'guest_count', label: 'Expected guest count', type: 'text', required: false, value: guestCount, placeholder: 'e.g. 10 guests', group: 'Host & Guests' },
      { id: 'event_date', label: 'Event date', type: 'date', required: true, value: eventDate, group: 'Schedule & Venue' },
      { id: 'event_time', label: 'Event time', type: 'text', required: false, value: eventTime, placeholder: 'e.g. 7:00 PM onwards', group: 'Schedule & Venue' },
      { id: 'venue', label: 'Venue & address', type: 'text', required: true, value: venue, placeholder: 'Location or venue address', group: 'Schedule & Venue' },
      { id: 'rsvp_details', label: 'RSVP details', type: 'text', required: false, value: rsvp, placeholder: 'Phone number, email, or reply-by date', group: 'RSVP & Notes' },
      { id: 'subject', label: 'Invitation heading', type: 'text', required: true, value: subjectVal, group: 'Invitation Message' },
      { id: 'message', label: 'Invitation message', type: 'textarea', required: true, value: messageVal, placeholder: 'Personal note for your guests', group: 'Invitation Message' },
    ];

    const v = {
      event_title: placeholderToken('Event / Occasion Title', eventTitle),
      host_name: placeholderToken('Host Name', hostName),
      invitees: placeholderToken('Guest Names / Invitees', invitees),
      venue: placeholderToken('Venue & Address', venue),
      event_time: eventTime ? String(eventTime) : '[Event Time]',
    };
    const bodyText =
      `Dear ${invitees ? 'Guests' : '[Guest Name(s)]'},\n\n`
      + `You are cordially invited${eventTitle ? ` to ${v.event_title}` : ' to join us'}.\n\n`
      + `${String(messageVal)}\n\n`
      + `Date: ${eventDate}\n`
      + `Time: ${v.event_time}\n`
      + `Venue: ${v.venue}`
      + `${guestCount ? `\nGuests: ${String(guestCount)}` : ''}`
      + `${invitees ? `\n\nInvited Guests:\n${v.invitees}` : ''}`
      + `${rsvp ? `\n\nRSVP: ${String(rsvp)}` : ''}\n\n`
      + `Warm regards,\n${v.host_name}`;

    const sections = [
      { id: 'header', heading: 'Invitation', bodyTemplate: subjectVal },
      { id: 'recipient', heading: 'Guests', bodyTemplate: guestCount ? `${String(guestCount)} guests` : v.invitees },
      { id: 'body', heading: 'Invitation body', bodyTemplate: bodyText },
    ];
    return documentDefinitionSchema.parse({
      title: eventTitle ? `Invitation — ${String(eventTitle)}` : 'Invitation',
      documentType: 'event_invitation',
      artifactType: 'invitation',
      purpose: eventTitle ? `Invitation for ${String(eventTitle)}` : 'Event invitation',
      recipient: 'Guests / Invitees',
      tone: 'warm',
      hideBrandHeader: true,
      fields,
      sections,
      body: bodyText,
      missingCriticalInformation: fields.filter((f) => f.required && (f.value == null || f.value === '')).map((f) => f.id),
    });
  }

  if (dt === 'general_document') {
    const docTitle = customDocTitleFromPrompt(String(intent.purpose || intent.requestedAction || 'Document'));
    const preparedBy = fieldVal(known, 'sender_name');
    const recipient = fieldVal(known, 'recipient') || intent.recipient || undefined;
    const date = fieldVal(known, 'letter_date') || todayIso();
    const summaryVal = fieldVal(known, 'requested_action') || intent.purpose || docTitle;
    const fields: DocumentField[] = [
      { id: 'document_title', label: 'Document title', type: 'text', required: true, value: docTitle, group: 'Overview' },
      { id: 'prepared_by', label: 'Prepared by', type: 'text', required: true, value: preparedBy, placeholder: 'Your name or department', group: 'Overview' },
      { id: 'recipient', label: 'Audience / recipient', type: 'text', required: false, value: recipient, placeholder: 'Who will read this document', group: 'Overview' },
      { id: 'document_date', label: 'Date', type: 'date', required: true, value: date, group: 'Overview' },
      { id: 'subject', label: 'Subject / subtitle', type: 'text', required: true, value: docTitle, group: 'Content' },
      { id: 'details', label: 'Main content', type: 'textarea', required: true, value: summaryVal, placeholder: 'Key facts, points, or message to include', group: 'Content' },
      { id: 'next_steps', label: 'Notes / next steps', type: 'textarea', required: false, value: fieldVal(known, 'notes'), placeholder: 'Optional closing notes or action items', group: 'Content' },
    ];
    const bodyText =
      `${recipient ? `To: ${String(recipient)}\n` : ''}Date: ${date}\n\n`
      + `${String(summaryVal)}\n\n`
      + `Prepared by: ${placeholderToken('Prepared By', preparedBy)}`;
    const sections = [
      { id: 'header', heading: 'Title', bodyTemplate: docTitle },
      { id: 'body', heading: 'Document body', bodyTemplate: bodyText },
    ];
    return documentDefinitionSchema.parse({
      title: docTitle,
      documentType: 'general_document',
      artifactType: intent.artifactType || 'document',
      purpose: docTitle,
      recipient: recipient ? String(recipient) : null,
      tone: intent.tone || 'professional',
      hideBrandHeader: true,
      fields,
      sections,
      body: bodyText,
      missingCriticalInformation: fields.filter((f) => f.required && (f.value == null || f.value === '')).map((f) => f.id),
    });
  }

  // General dynamic letter/email/document inferred from intent
  const recipient = String(fieldVal(known, 'recipient') || intent.recipient || 'Recipient');
  const date = fieldVal(known, 'letter_date') || todayIso();
  const isEmail = intent.artifactType === 'email' || dt === 'email_draft';
  const origin = fieldVal(known, 'origin_station');
  const dest = fieldVal(known, 'destination_station');
  const item = fieldVal(known, 'item_description');
  const subjectText = cleanSpaces(String(intent.purpose || intent.requestedAction || 'Formal Request'));
  const richDetails = fieldVal(known, 'requested_action') || (
    (item || origin || dest)
      ? `I am writing to formally request assistance regarding ${item ? String(item).toLowerCase() : 'transport / booking'}${origin ? ` from ${origin}` : ''}${dest ? ` to ${dest}` : ''}${fieldVal(known, 'letter_date') ? ` scheduled for ${fieldVal(known, 'letter_date')}` : ''}.`
      : intent.purpose || undefined
  );
  const fields: DocumentField[] = [
    { id: 'sender_name', label: 'Sender name', type: 'text', required: true, value: fieldVal(known, 'sender_name'), placeholder: 'Your full name', group: 'Sender & Recipient' },
    ...(isEmail ? [] : [{ id: 'sender_address', label: 'Sender address', type: 'text' as const, required: false, value: fieldVal(known, 'sender_address'), placeholder: 'Your address or contact', group: 'Sender & Recipient' }]),
    { id: 'recipient', label: 'Recipient', type: 'text', required: true, value: recipient, placeholder: 'Recipient name or title', group: 'Sender & Recipient' },
    ...(isEmail ? [] : [{ id: 'recipient_address', label: 'Recipient address', type: 'text' as const, required: false, value: fieldVal(known, 'recipient_address'), placeholder: 'Office / department / address', group: 'Sender & Recipient' }]),
    ...(origin ? [{ id: 'origin_station', label: 'From / Origin', type: 'text' as const, required: false, value: origin, group: 'Route & Schedule' }] : []),
    ...(dest ? [{ id: 'destination_station', label: 'To / Destination', type: 'text' as const, required: false, value: dest, group: 'Route & Schedule' }] : []),
    ...(item ? [{ id: 'item_description', label: 'Vehicle / item details', type: 'text' as const, required: false, value: item, group: 'Route & Schedule' }] : []),
    { id: 'letter_date', label: 'Date', type: 'date', required: true, value: date, group: 'Document Content' },
    { id: 'subject', label: 'Subject', type: 'text', required: true, value: subjectText, group: 'Document Content' },
    { id: 'requested_action', label: 'Requested action / key details', type: 'textarea', required: true, value: richDetails, placeholder: 'Main facts and request', group: 'Document Content' },
  ];
  const sections = [
    { id: 'header', heading: 'Subject', bodyTemplate: subjectText },
    { id: 'recipient', heading: 'To', bodyTemplate: `${recipient}${fieldVal(known, 'recipient_address') ? `\n${String(fieldVal(known, 'recipient_address'))}` : ''}\nDate: ${date}` },
    {
      id: 'body',
      heading: isEmail ? 'Email body' : 'Letter body',
      bodyTemplate:
        `Dear ${recipient},\n\n`
        + `${placeholderToken('Key Details', fieldVal(known, 'requested_action') || intent.purpose)}\n\n`
        + `Thank you for your time and assistance.\n\n`
        + `${isEmail ? 'Best regards,' : 'Yours faithfully,'}\n${placeholderToken('Sender Name', fieldVal(known, 'sender_name'))}`,
    },
  ];
  return documentDefinitionSchema.parse({
    title: isEmail ? `Email: ${subjectText.slice(0, 60)}` : `Letter to ${recipient}`,
    documentType: dt,
    artifactType: intent.artifactType || (isEmail ? 'email' : 'formal_letter'),
    purpose: subjectText,
    recipient,
    tone: intent.tone || 'formal',
    hideBrandHeader: true,
    fields,
    sections,
    body: sections.map((s) => (s.id === 'body' ? s.bodyTemplate : `${s.heading}: ${s.bodyTemplate}`)).join('\n\n'),
    missingCriticalInformation: fields.filter((f) => f.required && (f.value == null || f.value === '')).map((f) => f.id),
  });
}

function toBlueprintFieldType(t: DynamicFieldType): BlueprintField['type'] {
  return t;
}

/** Convert a validated DocumentDefinition into a DocumentBlueprint ready for preview, sidebar rendering, and export. */
export function buildDynamicBlueprint(defInput: DocumentDefinition): DocumentBlueprint {
  const def = documentDefinitionSchema.parse(defInput);
  const fields: BlueprintField[] = def.fields.map((f) => ({
    key: f.id,
    label: f.label,
    type: toBlueprintFieldType(f.type),
    required: f.required,
    placeholder: f.placeholder,
    helpText: f.helpText,
    options: f.options,
    group: f.group || 'Details',
    visibleWhen: f.visibleWhen,
    validation: f.validation,
    tab: 'details',
  }));
  const values: Record<string, string | number | boolean> = {};
  def.fields.forEach((f) => {
    if (f.value !== undefined) values[f.id] = f.value;
  });
  const sections: BlueprintSection[] = def.sections.map((s) => ({
    id: s.id,
    heading: s.heading,
    bodyTemplate: s.bodyTemplate,
  }));
  const id = `dyn_${def.documentType}_${Date.now().toString(36)}`;
  const family = resolveDocumentFamily({ docType: def.documentType });
  const design = defaultDesignForFamily(family, { hideBrandHeader: def.hideBrandHeader });
  return documentBlueprintSchema.parse({
    id,
    kind: 'document',
    title: def.title,
    docType: def.documentType,
    mode: 'dynamic',
    documentFamily: family,
    design,
    purpose: def.purpose,
    recipient: def.recipient ?? undefined,
    hideBrandHeader: def.hideBrandHeader,
    templateId: 'minimal',
    fields,
    values,
    sections,
    ...(family === 'academic_record' ? {
      academicRecord: {
        institution: values.institution ? String(values.institution) : undefined,
        examTitle: values.exam_title ? String(values.exam_title) : def.title,
        studentName: values.student_name ? String(values.student_name) : undefined,
        studentId: values.student_id ? String(values.student_id) : undefined,
        academicYear: values.academic_year ? String(values.academic_year) : undefined,
        programme: values.programme ? String(values.programme) : undefined,
        semester: values.semester ? String(values.semester) : undefined,
        issueDate: values.issue_date ? String(values.issue_date) : undefined,
        subjects: [],
      },
    } : {}),
    ...(family === 'identity_card' ? {
      identityCard: {
        organisation: values.organisation ? String(values.organisation) : undefined,
        personName: values.person_name ? String(values.person_name) : undefined,
        designation: values.designation ? String(values.designation) : undefined,
        idNumber: values.id_number ? String(values.id_number) : undefined,
        department: values.department ? String(values.department) : undefined,
        validFrom: values.valid_from ? String(values.valid_from) : undefined,
        validUntil: values.valid_until ? String(values.valid_until) : undefined,
        contact: values.contact ? String(values.contact) : undefined,
        emergencyContact: values.emergency_contact ? String(values.emergency_contact) : undefined,
      },
    } : {}),
    userTouchedFields: [],
    version: 1,
  });
}

/** Re-render synchronized dynamic sections & prose when sidebar fields change, preserving manual overrides. */
export function syncDynamicBlueprintContent(bp: DocumentBlueprint, opts: { forceBody?: boolean } = {}): DocumentBlueprint {
  const nextValues = { ...(bp.values || {}) };
  const touched = new Set(bp.userTouchedFields || []);
  const labelFor = (key: string): string => bp.fields.find((f) => f.key === key)?.label || key.replace(/_/g, ' ');
  const valStr = (key: string): string => {
    const v = nextValues[key];
    return v != null && String(v).trim() !== '' ? String(v).trim() : `[${labelFor(key)}]`;
  };
  const optVal = (key: string): string => {
    const v = nextValues[key];
    return v != null && String(v).trim() !== '' ? String(v).trim() : '';
  };

  if (touched.has('__body_manual__') && !opts.forceBody) {
    return { ...bp, values: nextValues, version: (bp.version || 1) + 1 };
  }
  const dt = bp.docType;

  if (dt === 'academic_marksheet') {
    const academicRecord = {
      ...(bp.academicRecord || { subjects: [] }),
      institution: optVal('institution') || bp.academicRecord?.institution,
      examTitle: optVal('exam_title') || bp.academicRecord?.examTitle || bp.title,
      studentName: optVal('student_name') || bp.academicRecord?.studentName,
      studentId: optVal('student_id') || bp.academicRecord?.studentId,
      academicYear: optVal('academic_year') || bp.academicRecord?.academicYear,
      programme: optVal('programme') || bp.academicRecord?.programme,
      semester: optVal('semester') || bp.academicRecord?.semester,
      issueDate: optVal('issue_date') || bp.academicRecord?.issueDate,
    };
    return { ...bp, values: nextValues, academicRecord, version: (bp.version || 1) + 1 };
  }

  if (dt === 'identity_card') {
    const identityCard = {
      ...(bp.identityCard || {}),
      organisation: optVal('organisation') || bp.identityCard?.organisation,
      personName: optVal('person_name') || bp.identityCard?.personName,
      designation: optVal('designation') || bp.identityCard?.designation,
      idNumber: optVal('id_number') || bp.identityCard?.idNumber,
      department: optVal('department') || bp.identityCard?.department,
      validFrom: optVal('valid_from') || bp.identityCard?.validFrom,
      validUntil: optVal('valid_until') || bp.identityCard?.validUntil,
      contact: optVal('contact') || bp.identityCard?.contact,
      emergencyContact: optVal('emergency_contact') || bp.identityCard?.emergencyContact,
    };
    return { ...bp, values: nextValues, identityCard, version: (bp.version || 1) + 1 };
  }

  let sections: BlueprintSection[] = bp.sections.map((s) => ({ ...s }));
  if (dt === 'railway_parcel_authorisation') {
    const consignment = nextValues.has_consignment !== false && optVal('consignment_number')
      ? ` under Consignment / RR No. ${optVal('consignment_number')}`
      : '';
    const extra = optVal('additional_instructions') ? `\n\n${optVal('additional_instructions')}` : '';
    const senderBlock = optVal('sender_address') ? `\n${optVal('sender_address')}` : '';
    sections = [
      { id: 'header', heading: 'Subject', bodyTemplate: `Authorisation to Collect ${valStr('item_description')} from ${valStr('railway_station')}` },
      { id: 'recipient', heading: 'To', bodyTemplate: `${valStr('recipient')}\n${valStr('railway_station')}\nDate: ${valStr('letter_date')}` },
      {
        id: 'body',
        heading: 'Letter body',
        bodyTemplate:
          `Dear Sir/Madam,\n\n`
          + `I, ${valStr('sender_name')}, hereby authorise ${valStr('authorised_person')}${optVal('relationship') ? ` (${optVal('relationship')})` : ''} to collect my ${valStr('item_description')}${consignment} arriving at ${valStr('railway_station')} on my behalf.\n\n`
          + `Kindly ${optVal('requested_action') || 'release and hand over the consignment upon ID verification'}. The authorised bearer is carrying valid government-issued photo identification and a copy of the booking receipt.${extra}\n\n`
          + `Thank you for your assistance.\n\nYours faithfully,\n${valStr('sender_name')}${senderBlock}`,
      },
    ];
  } else if (dt === 'railway_complaint') {
    const pnr = optVal('ticket_pnr') ? ` (PNR / Ticket No.: ${optVal('ticket_pnr')})` : '';
    sections = [
      { id: 'header', heading: 'Subject', bodyTemplate: `Formal Complaint: ${valStr('complaint_subject')}` },
      { id: 'recipient', heading: 'To', bodyTemplate: `${bp.recipient || 'The Station Master / Railway Officer'}\n${valStr('railway_station')}\nDate: ${valStr('letter_date')}` },
      {
        id: 'body',
        heading: 'Letter body',
        bodyTemplate:
          `Dear Sir/Madam,\n\n`
          + `I am writing to formally report an issue encountered on ${valStr('incident_date')} at ${valStr('railway_station')}${pnr}.\n\n`
          + `${valStr('incident_description')}\n\n`
          + `Requested Resolution: ${valStr('expected_resolution')}\n\n`
          + `I request you to look into this matter and provide a timely update.\n\n`
          + `Yours faithfully,\n${valStr('sender_name')}${optVal('contact_details') ? `\n${optVal('contact_details')}` : ''}`,
      },
    ];
  } else if (dt === 'student_visa_cover_letter') {
    sections = [
      { id: 'header', heading: 'Subject', bodyTemplate: `Cover Letter for Student Visa Application — ${valStr('programme')}` },
      { id: 'recipient', heading: 'To', bodyTemplate: `${bp.recipient || 'The Visa Officer'}\nEmbassy / High Commission of ${valStr('destination_country')}` },
      {
        id: 'body',
        heading: 'Letter body',
        bodyTemplate:
          `Dear Visa Officer,\n\n`
          + `I, ${valStr('applicant_name')}, submit this cover letter in support of my Student Visa application to pursue ${valStr('programme')} at ${valStr('institution')} in ${valStr('destination_country')}, commencing on ${valStr('intake_date')}.\n\n`
          + `Financial Arrangements: ${valStr('funding_details')}\n\n`
          + `${optVal('supporting_details') ? `${optVal('supporting_details')}\n\n` : ''}`
          + `I appreciate your consideration of my application.\n\nSincerely,\n${valStr('applicant_name')}`,
      },
    ];
  } else if (dt === 'school_leave_request') {
    sections = [
      { id: 'header', heading: 'Subject', bodyTemplate: `Application for Leave of Absence (${valStr('leave_start_date')} to ${valStr('leave_end_date')})` },
      { id: 'recipient', heading: 'To', bodyTemplate: `${valStr('recipient')}\n${valStr('school_name')}\nDate: ${valStr('letter_date')}` },
      {
        id: 'body',
        heading: 'Letter body',
        bodyTemplate:
          `Respected Sir/Madam,\n\n`
          + `I am ${valStr('student_name')}, a student of ${valStr('class_grade')}. I respectfully request leave from ${valStr('leave_start_date')} to ${valStr('leave_end_date')} due to ${valStr('leave_reason')}.\n\n`
          + `I will make sure to catch up on all missed lessons and assignments upon returning.\n\n`
          + `Thank you for your consideration.\n\nYours obediently,\n${valStr('student_name')}`,
      },
    ];
  } else if (dt === 'job_reference_letter') {
    sections = [
      { id: 'header', heading: 'Subject', bodyTemplate: `Employment Reference for ${valStr('candidate_name')}` },
      { id: 'recipient', heading: 'To', bodyTemplate: `${bp.recipient || 'To Whom It May Concern'}\nDate: ${valStr('letter_date')}` },
      {
        id: 'body',
        heading: 'Letter body',
        bodyTemplate:
          `Dear Hiring Manager,\n\n`
          + `I am pleased to provide an employment reference for ${valStr('candidate_name')}, who worked with me as ${valStr('candidate_role')} during ${valStr('employment_period')}.\n\n`
          + `${valStr('key_achievements')}\n\n`
          + `I recommend ${valStr('candidate_name')} without hesitation and would be happy to answer any further questions.\n\n`
          + `Sincerely,\n${valStr('referee_name')}\n${valStr('referee_title')}`,
      },
    ];
  } else if (dt === 'invoice') {
    sections = [
      { id: 'header', heading: 'Invoice', bodyTemplate: `Invoice ${valStr('invoice_number')} — Bill To: ${valStr('customer_name')}` },
      { id: 'details', heading: 'Dates & Currency', bodyTemplate: `Issue Date: ${valStr('issue_date')} · Currency: ${valStr('currency')}${optVal('due_date') ? ` · Due: ${optVal('due_date')}` : ''}` },
      { id: 'items', heading: 'Line Items', bodyTemplate: valStr('line_items') },
    ];
  } else if (dt === 'event_invitation') {
    const subj = optVal('subject') || (optVal('event_title') ? `You're Invited: ${optVal('event_title')}` : 'Invitation');
    const guestCount = optVal('guest_count');
    const invitees = optVal('invitees');
    const eventTime = optVal('event_time');
    const rsvp = optVal('rsvp_details');
    sections = [
      { id: 'header', heading: 'Invitation', bodyTemplate: subj },
      { id: 'recipient', heading: 'Guests', bodyTemplate: guestCount ? `${guestCount} guests` : valStr('invitees') },
      {
        id: 'body',
        heading: 'Invitation body',
        bodyTemplate:
          `Dear ${invitees ? 'Guests' : '[Guest Name(s)]'},\n\n`
          + `You are cordially invited${optVal('event_title') ? ` to ${optVal('event_title')}` : ' to join us'}.\n\n`
          + `${valStr('message')}\n\n`
          + `Date: ${valStr('event_date')}\n`
          + `Time: ${eventTime || '[Event Time]'}\n`
          + `Venue: ${valStr('venue')}`
          + `${guestCount ? `\nGuests: ${guestCount}` : ''}`
          + `${invitees ? `\n\nInvited Guests:\n${invitees}` : ''}`
          + `${rsvp ? `\n\nRSVP: ${rsvp}` : ''}\n\n`
          + `Warm regards,\n${valStr('host_name')}`,
      },
    ];
  } else if (dt === 'general_document') {
    const docTitle = optVal('subject') || optVal('document_title') || bp.title;
    const rec = optVal('recipient');
    const notes = optVal('next_steps');
    sections = [
      { id: 'header', heading: 'Title', bodyTemplate: docTitle },
      {
        id: 'body',
        heading: 'Document body',
        bodyTemplate:
          `${rec ? `To: ${rec}\n` : ''}Date: ${valStr('document_date')}\n\n`
          + `${valStr('details')}`
          + `${notes ? `\n\n${notes}` : ''}\n\n`
          + `Prepared by: ${valStr('prepared_by')}`,
      },
    ];
  } else {
    const recipientFieldExists = bp.fields.some((f) => f.key === 'recipient');
    const recipientAddressExists = bp.fields.some((f) => f.key === 'recipient_address');
    const recName = recipientFieldExists ? valStr('recipient') : (bp.recipient || 'Recipient');
    const recAddr = recipientAddressExists && optVal('recipient_address') ? `\n${optVal('recipient_address')}` : '';
    const senderName = bp.fields.some((f) => f.key === 'sender_name')
      ? valStr('sender_name')
      : valStr('applicant_name');
    sections = [
      { id: 'header', heading: 'Subject', bodyTemplate: optVal('subject') || bp.purpose || bp.title },
      { id: 'recipient', heading: 'To', bodyTemplate: `${recName}${recAddr}\nDate: ${valStr('letter_date')}` },
      {
        id: 'body',
        heading: 'Letter body',
        bodyTemplate:
          `Dear ${recName},\n\n`
          + `${valStr('requested_action')}\n\n`
          + `Thank you for your time and assistance.\n\n`
          + `Yours faithfully,\n${senderName}${optVal('sender_address') ? `\n${optVal('sender_address')}` : ''}`,
      },
    ];
  }

  return {
    ...bp,
    values: nextValues,
    sections,
    version: (bp.version || 1) + 1,
  };
}

/** Apply natural-language editing instructions to an active dynamic document, honoring userTouchedFields. */
export function editDynamicBlueprint(bp: DocumentBlueprint, instruction: string): {
  blueprint: DocumentBlueprint;
  summary: string;
  appliedKeys: string[];
  skippedKeys: string[];
} {
  const low = cleanSpaces(instruction).toLowerCase();
  const known = extractKnownInformation(instruction);
  let nextFields = bp.fields.map((f) => ({ ...f }));
  const patch: Record<string, string | number | boolean> = {};
  const changes: string[] = [];

  // Map extracted facts onto matching field keys in this document
  const senderKey = ['sender_name', 'applicant_name', 'student_name', 'referee_name'].find((k) => nextFields.some((f) => f.key === k)) || 'sender_name';
  if (known.sender_name) {
    if (!nextFields.some((f) => f.key === senderKey)) {
      nextFields.unshift({ key: senderKey, label: 'Sender name', type: 'text', required: true, group: 'Sender', tab: 'details' });
    }
    patch[senderKey] = String(known.sender_name);
    changes.push(`updated ${senderKey} to "${known.sender_name}"`);
  }

  if (known.recipient) {
    const recKey = nextFields.some((f) => f.key === 'recipient') ? 'recipient' : undefined;
    if (recKey) {
      patch[recKey] = String(known.recipient);
    }
    bp = { ...bp, recipient: String(known.recipient) };
    changes.push(`changed recipient to "${known.recipient}"`);
  }

  // Remove recipient address if requested
  if (/\bremove\b.*\b(recipient(?:'s)?\s+address)\b/i.test(low)) {
    nextFields = nextFields.filter((f) => f.key !== 'recipient_address');
    const cleanedValues = { ...(bp.values || {}) };
    delete cleanedValues.recipient_address;
    const cleanedSections = bp.sections.map((s) => ({
      ...s,
      bodyTemplate: s.bodyTemplate.replace(/\n\[Recipient Address\]/gi, ''),
    }));
    bp = { ...bp, fields: nextFields, values: cleanedValues, sections: cleanedSections };
    changes.push('removed recipient address field and section line');
  }

  // Honour manual edit locks when applying known patches via applyDocumentPatch
  let nextBp: DocumentBlueprint = { ...bp, fields: nextFields };
  let appliedKeys: string[] = [];
  let skippedKeys: string[] = [];
  if (Object.keys(patch).length) {
    const res = applyDocumentPatch(nextBp, { fields: patch }, { force: false });
    nextBp = res.blueprint;
    appliedKeys = res.changedFields;
    skippedKeys = res.conflicts.map((c) => c.key);
  }

  // Re-sync sections unless user locked manual body, then apply prose transformations
  const touched = new Set(nextBp.userTouchedFields || []);
  if (!touched.has('__body_manual__')) {
    nextBp = syncDynamicBlueprintContent(nextBp);
  }

  const bodyIdx = nextBp.sections.findIndex((s) => s.id === 'body');
  if (bodyIdx >= 0) {
    let body = nextBp.sections[bodyIdx].bodyTemplate;
    if (/\b(more formal|more professional|formal language|professional tone)\b/i.test(low)) {
      body = body
        .replace(/\bHi\b|\bHello\b/g, 'Dear Sir/Madam')
        .replace(/\bThanks\b/gi, 'Thank you for your prompt attention and cooperation')
        .replace(/\bBest,\s*$/m, 'Yours faithfully,')
        .replace(/\bcollect my\b/gi, 'collect the aforementioned');
      if (!/I respectfully submit this request/i.test(body) && !/Dear Visa Officer/i.test(body)) {
        body = body.replace(/\n\nThank you/i, '\n\nI kindly request your formal consideration and cooperation in this matter.\n\nThank you');
      }
      changes.push('elevated tone to formal language');
    }
    if (/\b(shorter|concise|brief|shorten)\b/i.test(low)) {
      const paras = body.split(/\n{2,}/).filter(Boolean);
      if (paras.length > 3) {
        body = [paras[0], paras[1], paras[paras.length - 1]].join('\n\n');
      }
      changes.push('shortened letter body while preserving core details');
    }
    if (/\b(urgency|urgent|asap|priority)\b/i.test(low) && /\badd\b/i.test(low)) {
      const urgencyLine = 'As this matter is time-sensitive, I kindly request priority attention and earliest processing.';
      if (!body.includes(urgencyLine)) {
        body = body.replace(/\n\n(Thank you|I appreciate|Yours|Sincerely)/i, `\n\n${urgencyLine}\n\n$1`);
      }
      changes.push('added an urgency paragraph');
    }
    nextBp.sections[bodyIdx] = { ...nextBp.sections[bodyIdx], bodyTemplate: body };
  }

  // User typed "add my name to the letter" without stating their actual name -> keep honest placeholder & tell user
  if (/\badd my name\b/i.test(low) && !known.sender_name && !nextBp.values[senderKey]) {
    changes.push(`kept [${senderKey.replace(/_/g, ' ')}] ready — share your name to fill it in`);
  }

  nextBp.version = (nextBp.version || 1) + 1;

  return {
    blueprint: nextBp,
    summary: changes.length ? changes.join('; ') : 'Updated active document.',
    appliedKeys,
    skippedKeys,
  };
}

/** Validate dynamic document for relevance, unresolved tokens, missing required fields, and non-fabrication. */
export function validateDynamicDocument(bp: DocumentBlueprint, expectedIntent?: Partial<RequestIntent>): ValidationReport {
  const issues: string[] = [];
  const valTexts = Object.values(bp.values || {}).map((v) => String(v ?? ''));
  const secTexts = (bp.sections || []).map((s) => `${s.heading || ''}\n${s.bodyTemplate || ''}`);
  const allText = [bp.title, ...valTexts, ...secTexts].join('\n');

  const unresolvedTokens = detectUnresolvedTemplateTokens(allText);
  if (unresolvedTokens.length) {
    issues.push(`Unresolved template variables detected: ${unresolvedTokens.join(', ')}`);
  }

  const missingRequiredFields: Array<{ key: string; label: string }> = [];
  (bp.fields || []).forEach((f) => {
    if (!f.required) return;
    if (f.visibleWhen) {
      const ctrl = bp.values?.[f.visibleWhen.fieldId];
      if (ctrl !== f.visibleWhen.equals) return;
    }
    const val = bp.values?.[f.key];
    if (val == null || String(val).trim() === '') {
      missingRequiredFields.push({ key: f.key, label: f.label });
    }
  });

  // Check for unrelated visa / demo leakage when intent is non-visa
  const unrelatedTermsFound: string[] = [];
  const isVisa = bp.docType === 'student_visa_cover_letter' || expectedIntent?.documentType === 'student_visa_cover_letter';
  if (!isVisa && /\b(student visa|northfield university|msc design informatics|mira patel|air resume)\b/i.test(allText)) {
    unrelatedTermsFound.push('unrelated visa/demo content');
    issues.push('Document contains unrelated template defaults (visa or demo company terms).');
  }

  if (expectedIntent?.recipient && expectedIntent.recipient !== 'Recipient') {
    const recTok = String(expectedIntent.recipient).split(/[\s/]+/).find((w) => w.length >= 4);
    if (recTok && !allText.toLowerCase().includes(recTok.toLowerCase()) && !String(bp.recipient || '').toLowerCase().includes(recTok.toLowerCase())) {
      issues.push(`Recipient mismatch: expected "${expectedIntent.recipient}".`);
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    unresolvedTokens,
    missingRequiredFields,
    unrelatedTermsFound,
  };
}

/** Convenience end-to-end helper: interpret input, generate definition & validated blueprint, and validate it. */
export function buildDynamicDocumentFromRequest(input: string, opts: AnalyzeIntentOptions = {}): {
  intent: RequestIntent;
  definition?: DocumentDefinition;
  blueprint?: DocumentBlueprint;
  validation?: ValidationReport;
} {
  const intent = analyzeRequestIntent(input, opts);
  if (intent.needsClarification || intent.intent !== 'create_document') {
    return { intent };
  }
  const definition = generateDocumentDefinition(intent);
  const blueprint = buildDynamicBlueprint(definition);
  const validation = validateDynamicDocument(blueprint, intent);
  return { intent, definition, blueprint, validation };
}

/** Optional model-assisted intent interpretation with strict Zod + Rule A–D guardrails. */
export async function interpretWithModel(
  runtime: { generate: (messages: Array<{ role: string; content: string }>, options?: Record<string, unknown>) => Promise<{ text: string }> } | null | undefined,
  input: string,
  opts: AnalyzeIntentOptions = {},
): Promise<RequestIntent> {
  const baseline = analyzeRequestIntent(input, opts);
  if (!runtime || typeof runtime.generate !== 'function') return baseline;

  try {
    const prompt = [
      'Classify the user message into strict JSON matching RequestIntent.',
      'Rules: (1) If writing a letter and purpose is missing, set needsClarification=true and ask what the letter is about.',
      '(2) Never assume Student Visa unless explicitly asked for a visa.',
      '(3) Never invent user names, addresses, or ticket numbers in knownInformation.',
      `Active document: ${opts.activeDocument?.title || 'none'}`,
      `User message: ${input}`,
    ].join('\n');
    const res = await runtime.generate([{ role: 'user', content: prompt }], { maxTokens: 320, temperature: 0.1 });
    const jsonMatch = String(res?.text || '').match(/\{[\s\S]*\}/);
    if (!jsonMatch) return baseline;
    const parsed = requestIntentSchema.safeParse(JSON.parse(jsonMatch[0]));
    if (!parsed.success) return baseline;
    // Rule A/B safety guard: never let a small model bypass clarification when baseline detected missing purpose,
    // and never let it hallucinate student visa for a non-visa prompt.
    if (baseline.needsClarification && !parsed.data.needsClarification) return baseline;
    if (parsed.data.documentType === 'student_visa_cover_letter' && !/\bvisa\b/i.test(input)) return baseline;
    return parsed.data;
  } catch {
    return baseline;
  }
}
