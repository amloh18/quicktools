#!/usr/bin/env python3
"""QuickDoc Sets & Forms CLI for Hermes Agent.

Provides inspection, updates, and management of QuickDoc official forms,
guided sets, and country / target-country link mappings stored in PostgreSQL.
"""

import argparse
import hashlib
import json
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional

COUNTRY_WORDS = {
    "IN": ["india", "passport seva", "crs", "incometax.gov.in"],
    "US": ["united states", "usa", "state.gov", "uscis", "irs.gov"],
    "GB": ["united kingdom", "uk", "gov.uk"],
    "CA": ["canada", "ircc", "canada.ca"],
    "AU": ["australia", "immi.homeaffairs.gov.au", "passports.gov.au"],
    "AE": ["uae", "united arab emirates", "icp.gov.ae"],
    "SG": ["singapore", "ica.gov.sg"],
    "DE": ["germany", "make-it-in-germany", "bmi.bund.de", "elster.de"],
    "NZ": ["new zealand", "immigration.govt.nz"],
    "IE": ["ireland", "irish", "irishimmigration.ie", "dfa.ie"],
    "NL": ["netherlands", "holland", "ind.nl"],
    "FR": ["france", "french", "france-visas.gouv.fr"],
    "EU": ["schengen", "europe", "european union", "ec.europa.eu"],
    "JP": ["japan", "digital agency", "mofa"],
    "CH": ["switzerland", "swiss", "ch.ch"],
    "ES": ["spain", "spanish", "comercio.gob.es"],
    "IT": ["italy", "italian", "esteri.it"],
    "PT": ["portugal", "portuguese", "vistos.mne.gov.pt"],
    "SE": ["sweden", "swedish", "migrationsverket"],
    "SA": ["saudi", "saudi arabia", "mofa"],
    "QA": ["qatar", "moi.gov.qa"],
    "MY": ["malaysia", "malaysian", "imi.gov.my"],
    "TH": ["thailand", "thai", "thaievisa"],
    "PL": ["poland", "polish", "gov.pl"],
    "AT": ["austria", "austrian"],
    "BE": ["belgium", "belgian"],
    "ZA": ["south africa", "south african"],
    "KR": ["korea", "korean", "south korea"],
    "BR": ["brazil", "brazilian", "gov.br"],
    "MX": ["mexico", "mexican", "inm.gob.mx"],
}

REGION_WORDS = {
    "DE": ["schengen", "europe", "european union"],
    "FR": ["schengen", "europe", "european union"],
    "NL": ["schengen", "europe", "european union"],
    "IE": ["europe", "european union"],
    "ES": ["schengen", "europe", "european union"],
    "IT": ["schengen", "europe", "european union"],
    "PT": ["schengen", "europe", "european union"],
    "SE": ["schengen", "europe", "european union"],
    "AT": ["schengen", "europe", "european union"],
    "BE": ["schengen", "europe", "european union"],
    "PL": ["schengen", "europe", "european union"],
}


def get_postgres_container() -> str:
  try:
    out = (
        subprocess.check_output(
            ["docker", "ps", "-q", "-f", "name=dokploy-postgres"]
        )
        .decode()
        .strip()
    )
    if out:
      return out.splitlines()[0]
  except Exception:
    pass
  return "dokploy-postgres"


def psql_query(sql: str, as_json: bool = False) -> Any:
  container = get_postgres_container()
  proc = subprocess.Popen(
      [
          "docker",
          "exec",
          "-i",
          container,
          "psql",
          "-U",
          "dokploy",
          "-d",
          "quickdoc",
          "-t",
          "-A",
      ],
      stdin=subprocess.PIPE,
      stdout=subprocess.PIPE,
      stderr=subprocess.PIPE,
  )
  stdout, stderr = proc.communicate(input=sql.encode("utf-8"))
  if proc.returncode != 0:
    err_msg = stderr.decode("utf-8").strip()
    raise RuntimeError(f"Database error: {err_msg}")
  raw = stdout.decode("utf-8").strip()
  if not raw:
    return None if as_json else ""
  if as_json:
    try:
      return json.loads(raw)
    except json.JSONDecodeError:
      return raw
  return raw


def resolve_link(
    form: Dict[str, Any], country: str = "", target: str = ""
) -> Dict[str, Any]:
  t_code = (target or "").upper()
  o_code = (country or "").upper()
  links = form.get("metadata", {}).get("links", []) or []

  def rank(link: Dict[str, Any]) -> int:
    l_target = str(
        link.get("target") or link.get("targetCountry") or ""
    ).upper()
    l_origin = str(
        link.get("origin")
        or link.get("originCountry")
        or link.get("country")
        or ""
    ).upper()
    label = str(link.get("label") or "").lower()

    if l_target and l_origin and l_target == t_code and l_origin == o_code:
      return 0
    if l_target and l_target == t_code:
      return 1
    if l_origin and l_origin == o_code:
      return 2

    t_words = COUNTRY_WORDS.get(t_code, [t_code.lower()] if t_code else [])
    if any(w in label for w in t_words if w):
      return 3

    o_words = COUNTRY_WORDS.get(o_code, [o_code.lower()] if o_code else [])
    if any(w in label for w in o_words if w):
      return 4

    reg_words = REGION_WORDS.get(t_code, []) + REGION_WORDS.get(o_code, [])
    if any(w in label for w in reg_words if w):
      return 5

    return 6

  sorted_links = sorted(links, key=rank)
  resolved_url = form.get("url", "")
  resolved_label = "Default URL"
  matched_link = None

  if sorted_links:
    top = sorted_links[0]
    top_rank = rank(top)
    if top_rank < 6 or form.get("jurisdiction") in ("MULTI", "", None):
      resolved_url = top.get("url", resolved_url)
      resolved_label = top.get("label", "Matched portal")
      matched_link = top

  return {
      "form_id": form.get("id"),
      "form_label": form.get("label"),
      "authority": form.get("authority"),
      "jurisdiction": form.get("jurisdiction"),
      "resolved_url": resolved_url,
      "resolved_label": resolved_label,
      "matched_link": matched_link,
      "total_links": len(links),
  }


# ================= COMMAND IMPLEMENTATIONS =================


def cmd_status(args: argparse.Namespace) -> None:
  sql = """
    SELECT json_build_object(
      'forms_total', (SELECT count(*) FROM official_forms),
      'forms_active', (SELECT count(*) FROM official_forms WHERE status = 'active'),
      'set_links', (SELECT count(*) FROM official_form_sets),
      'sources', (SELECT count(*) FROM official_form_sources),
      'regions', (SELECT count(*) FROM regions WHERE active),
      'services', (SELECT coalesce(json_agg(distinct service_id), '[]'::json) FROM official_form_sets)
    );
    """
  data = psql_query(sql, as_json=True)
  if args.json:
    print(json.dumps(data, indent=2))
    return

  print(" QuickDoc Database Status")
  print("=" * 45)
  print(f"• Active Forms:   {data.get('forms_active')} / {data.get('forms_total')}")
  print(f"• Set Mappings:   {data.get('set_links')}")
  print(f"• Form Sources:   {data.get('sources')}")
  print(f"• Regions:        {data.get('regions')} active")
  print(f"• Active Services: {', '.join(data.get('services', []))}")


def cmd_list_sets(args: argparse.Namespace) -> None:
  service_clause = (
      f"WHERE service_id = '{args.service}'" if args.service else ""
  )
  sql = f"""
    SELECT json_agg(row_to_json(s)) FROM (
      SELECT service_id, set_id, count(*) as forms_count
      FROM official_form_sets
      {service_clause}
      GROUP BY service_id, set_id
      ORDER BY service_id, set_id
    ) s;
    """
  data = psql_query(sql, as_json=True) or []
  if args.json:
    print(json.dumps(data, indent=2))
    return

  print(
      f" Guided Sets {f'for [{args.service}]' if args.service else 'Catalogue'}"
  )
  print("=" * 55)
  for item in data:
    print(
        f"• {item['service_id']:<12} / {item['set_id']:<24} ({item['forms_count']} forms)"
    )


def cmd_get_set(args: argparse.Namespace) -> None:
  sql = f"""
    SELECT json_agg(row_to_json(t)) FROM (
      SELECT f.id, f.label, f.authority, f.url, f.jurisdiction, f.notes, f.status, f.metadata, s.position
      FROM official_forms f
      JOIN official_form_sets s ON s.form_id = f.id
      WHERE s.service_id = '{args.service}' AND s.set_id = '{args.set}'
      ORDER BY s.position, f.label
    ) t;
    """
  forms = psql_query(sql, as_json=True) or []
  if args.json:
    print(json.dumps(forms, indent=2))
    return

  country_desc = ""
  if args.country or args.target:
    country_desc = f" [Origin: {args.country or 'Any'} -> Target: {args.target or 'Any'}]"

  print(f" Set: {args.service} / {args.set}{country_desc}")
  print("=" * 70)
  if not forms:
    print("No forms mapped to this set.")
    return

  for i, f in enumerate(forms):
    resolution = resolve_link(
        f, country=args.country or "", target=args.target or ""
    )
    print(f"\n{i+1}. [{f['id']}] {f['label']}")
    print(f"   Authority:    {f.get('authority') or 'N/A'}")
    print(f"   Jurisdiction: {f.get('jurisdiction') or 'MULTI'}")
    print(f"   Target URL:   {resolution['resolved_url']}")
    if resolution["matched_link"]:
      print(f"   Matched By:   {resolution['resolved_label']}")
    links = f.get("metadata", {}).get("links", [])
    if links:
      print(f"   Available Country Links ({len(links)}):")
      for l in links[:8]:
        tag = ""
        if l.get("target"):
          tag += f"[Target:{l['target']}] "
        if l.get("origin") or l.get("country"):
          tag += f"[Origin:{l.get('origin') or l.get('country')}] "
        print(f"     - {tag}{l.get('label')}: {l.get('url')}")
      if len(links) > 8:
        print(f"     ... and {len(links) - 8} more links")


def cmd_get_form(args: argparse.Namespace) -> None:
  sql = f"""
    SELECT json_build_object(
      'form', (SELECT row_to_json(f) FROM (SELECT * FROM official_forms WHERE id = '{args.form_id}') f),
      'sets', (SELECT coalesce(json_agg(row_to_json(s)), '[]'::json) FROM (
                 SELECT service_id, set_id, position FROM official_form_sets WHERE form_id = '{args.form_id}' ORDER BY service_id, set_id
               ) s),
      'versions_count', (SELECT count(*) FROM official_form_versions WHERE form_id = '{args.form_id}')
    );
    """
  data = psql_query(sql, as_json=True) or {}
  form = data.get("form")
  if not form:
    print(f"Error: Form '{args.form_id}' not found.")
    sys.exit(1)

  if args.json:
    print(json.dumps(data, indent=2))
    return

  print(f" Official Form: {form['id']}")
  print("=" * 60)
  print(f"Title:        {form['label']}")
  print(f"Authority:    {form.get('authority') or 'N/A'}")
  print(f"Default URL:  {form['url']}")
  print(f"Jurisdiction: {form.get('jurisdiction') or 'MULTI'}")
  print(f"Status:       {form.get('status')}")
  print(f"Notes:        {form.get('notes') or 'N/A'}")
  print(f"Versions:     {data.get('versions_count')} revisions")

  sets = data.get("sets", [])
  if sets:
    print("\nMapped Sets:")
    for s in sets:
      print(f"  • {s['service_id']}/{s['set_id']} (pos: {s['position']})")

  links = form.get("metadata", {}).get("links", [])
  print(f"\nCountry & Target Links ({len(links)}):")
  for l in links:
    meta_str = []
    if l.get("target"):
      meta_str.append(f"Target: {l['target']}")
    if l.get("origin") or l.get("country"):
      meta_str.append(f"Origin: {l.get('origin') or l.get('country')}")
    tag = f" ({', '.join(meta_str)})" if meta_str else ""
    print(f"  • {l.get('label')}{tag}")
    print(f"    URL: {l.get('url')}")


def cmd_add_link(args: argparse.Namespace) -> None:
  form_id = args.form_id
  sql_get = f"SELECT metadata FROM official_forms WHERE id = '{form_id}';"
  raw_meta = psql_query(sql_get, as_json=True)
  if raw_meta is None:
    print(f"Error: Form '{form_id}' does not exist.")
    sys.exit(1)

  meta = raw_meta if isinstance(raw_meta, dict) else {}
  links = meta.get("links", [])
  if not isinstance(links, list):
    links = []

  new_link = {
      "label": args.label.strip(),
      "url": args.url.strip(),
  }
  if args.target:
    new_link["target"] = args.target.strip().upper()
  if args.country or args.origin:
    new_link["origin"] = (args.origin or args.country).strip().upper()
    new_link["country"] = new_link["origin"]
  if args.notes:
    new_link["notes"] = args.notes.strip()

  updated = False
  for idx, existing in enumerate(links):
    if (args.target and existing.get("target") == new_link.get("target")) or (
        existing.get("url") == new_link["url"]
    ):
      links[idx] = new_link
      updated = True
      break

  if not updated:
    links.append(new_link)

  meta["links"] = links
  new_meta_json = json.dumps(meta).replace("'", "''")

  sql_update = f"""
    UPDATE official_forms
    SET metadata = '{new_meta_json}'::jsonb,
        last_changed_at = now(),
        updated_at = now()
    WHERE id = '{form_id}';
    """
  psql_query(sql_update)
  print(
      f" Link {'updated' if updated else 'added'} successfully for form"
      f" [{form_id}]:"
  )
  print(
      f"  • Label:  {new_link['label']}\n  • URL:    {new_link['url']}\n  •"
      f" Target: {new_link.get('target', 'None')}\n  • Origin:"
      f" {new_link.get('origin', 'None')}"
  )


def cmd_remove_link(args: argparse.Namespace) -> None:
  form_id = args.form_id
  sql_get = f"SELECT metadata FROM official_forms WHERE id = '{form_id}';"
  raw_meta = psql_query(sql_get, as_json=True)
  if raw_meta is None:
    print(f"Error: Form '{form_id}' does not exist.")
    sys.exit(1)

  meta = raw_meta if isinstance(raw_meta, dict) else {}
  links = meta.get("links", [])
  before_len = len(links)

  if args.url:
    links = [l for l in links if l.get("url") != args.url]
  elif args.target:
    links = [l for l in links if l.get("target") != args.target.upper()]
  elif args.label:
    links = [l for l in links if l.get("label") != args.label]

  if len(links) == before_len:
    print("No matching link found to remove.")
    return

  meta["links"] = links
  new_meta_json = json.dumps(meta).replace("'", "''")
  sql_update = f"""
    UPDATE official_forms
    SET metadata = '{new_meta_json}'::jsonb,
        last_changed_at = now(),
        updated_at = now()
    WHERE id = '{form_id}';
    """
  psql_query(sql_update)
  print(
      f" Removed {before_len - len(links)} link(s) from form [{form_id}]."
      f" Remaining: {len(links)}"
  )


def cmd_add_to_set(args: argparse.Namespace) -> None:
  pos = int(args.position) if args.position is not None else 0
  sql = f"""
    INSERT INTO official_form_sets (form_id, service_id, set_id, position)
    VALUES ('{args.form_id}', '{args.service}', '{args.set}', {pos})
    ON CONFLICT (form_id, service_id, set_id) DO UPDATE SET position = excluded.position;
    """
  psql_query(sql)
  print(
      f" Form [{args.form_id}] mapped to set [{args.service}/{args.set}] at"
      f" position {pos}."
  )


def cmd_remove_from_set(args: argparse.Namespace) -> None:
  sql = f"""
    DELETE FROM official_form_sets
    WHERE form_id = '{args.form_id}' AND service_id = '{args.service}' AND set_id = '{args.set}';
    """
  psql_query(sql)
  print(f" Form [{args.form_id}] removed from set [{args.service}/{args.set}].")


def cmd_update_form(args: argparse.Namespace) -> None:
  sets_clause = []
  if args.label:
    sets_clause.append(f"label = '{args.label.replace("'", "''")}'")
  if args.url:
    sets_clause.append(f"url = '{args.url.replace("'", "''")}'")
  if args.authority:
    sets_clause.append(f"authority = '{args.authority.replace("'", "''")}'")
  if args.jurisdiction:
    sets_clause.append(
        f"jurisdiction = '{args.jurisdiction.replace("'", "''").upper()}'"
    )
  if args.notes:
    sets_clause.append(f"notes = '{args.notes.replace("'", "''")}'")
  if args.status:
    sets_clause.append(f"status = '{args.status}'")

  if not sets_clause:
    print("Nothing to update.")
    return

  sets_clause.append("updated_at = now()")
  sets_clause.append("last_changed_at = now()")
  sql = f"""
    UPDATE official_forms
    SET {', '.join(sets_clause)}
    WHERE id = '{args.form_id}';
    """
  psql_query(sql)
  print(f" Form [{args.form_id}] updated successfully.")


def cmd_create_form(args: argparse.Namespace) -> None:
  form_id = args.id
  label = args.label.replace("'", "''")
  url = args.url.replace("'", "''")
  authority = (args.authority or "").replace("'", "''")
  jurisdiction = (args.jurisdiction or "MULTI").replace("'", "''").upper()
  notes = (args.notes or "").replace("'", "''")

  hash_val = hashlib.sha256(f"{label}\n{url}".encode("utf-8")).hexdigest()
  meta = json.dumps({"links": []}).replace("'", "''")

  sql = f"""
    INSERT INTO official_forms (id, label, authority, url, jurisdiction, notes, language, status, checksum, metadata)
    VALUES ('{form_id}', '{label}', '{authority}', '{url}', '{jurisdiction}', '{notes}', 'en', 'active', '{hash_val}', '{meta}'::jsonb)
    ON CONFLICT (id) DO UPDATE SET
      label = excluded.label,
      url = excluded.url,
      authority = excluded.authority,
      jurisdiction = excluded.jurisdiction,
      notes = excluded.notes,
      updated_at = now();
    """
  psql_query(sql)

  if args.sets:
    for item in args.sets.split(","):
      item = item.strip()
      if "/" in item:
        svc, st = item.split("/", 1)
        sql_map = f"""
                INSERT INTO official_form_sets (form_id, service_id, set_id, position)
                VALUES ('{form_id}', '{svc}', '{st}', 0)
                ON CONFLICT (form_id, service_id, set_id) DO NOTHING;
                """
        psql_query(sql_map)

  print(f" Form [{form_id}] created and configured.")


def main():
  parser = argparse.ArgumentParser(
      description="QuickDoc Sets & Forms CLI for Hermes"
  )
  subparsers = parser.add_subparsers(dest="command", required=True)

  # status
  p_status = subparsers.add_parser(
      "status", help="Show database overview and counts"
  )
  p_status.add_argument("--json", action="store_true", help="Output JSON")

  # list-sets
  p_sets = subparsers.add_parser("list-sets", help="List guided sets")
  p_sets.add_argument(
      "service",
      nargs="?",
      help="Optional service filter (immigration, travel, tax, etc.)",
  )
  p_sets.add_argument("--json", action="store_true", help="Output JSON")

  # get-set
  p_get_set = subparsers.add_parser(
      "get-set", help="View forms and link resolutions for a set"
  )
  p_get_set.add_argument("service", help="Service ID (e.g. immigration)")
  p_get_set.add_argument("set", help="Set ID (e.g. student-visa)")
  p_get_set.add_argument(
      "--country", help="User origin country code (e.g. IN)"
  )
  p_get_set.add_argument(
      "--target", help="Destination target country code (e.g. DE)"
  )
  p_get_set.add_argument("--json", action="store_true", help="Output JSON")

  # get-form
  p_get_form = subparsers.add_parser(
      "get-form", help="Inspect a specific form and all its country links"
  )
  p_get_form.add_argument("form_id", help="Form ID")
  p_get_form.add_argument("--json", action="store_true", help="Output JSON")

  # add-link
  p_add_link = subparsers.add_parser(
      "add-link", help="Add or update a country/target-country link for a form"
  )
  p_add_link.add_argument("form_id", help="Form ID")
  p_add_link.add_argument(
      "--label", required=True, help="Link label (e.g. Germany Student Permit)"
  )
  p_add_link.add_argument(
      "--url", required=True, help="Target portal HTTPS URL"
  )
  p_add_link.add_argument(
      "--target", help="Destination country ISO code (e.g. DE, CA, US)"
  )
  p_add_link.add_argument(
      "--country",
      help="Origin/applicant country ISO code (e.g. IN, US, GB)",
  )
  p_add_link.add_argument(
      "--origin", help="Alias for --country", dest="origin"
  )
  p_add_link.add_argument("--notes", help="Optional note")

  # remove-link
  p_rem_link = subparsers.add_parser(
      "remove-link", help="Remove a link from a form"
  )
  p_rem_link.add_argument("form_id", help="Form ID")
  p_rem_link.add_argument("--url", help="Exact URL to remove")
  p_rem_link.add_argument("--target", help="Remove by target country code")
  p_rem_link.add_argument("--label", help="Remove by link label")

  # add-to-set
  p_add_set = subparsers.add_parser(
      "add-to-set", help="Map a form into a guided set"
  )
  p_add_set.add_argument("service", help="Service ID")
  p_add_set.add_argument("set", help="Set ID")
  p_add_set.add_argument("form_id", help="Form ID")
  p_add_set.add_argument(
      "--position", type=int, default=0, help="Display order position"
  )

  # remove-from-set
  p_rem_set = subparsers.add_parser(
      "remove-from-set", help="Remove a form from a guided set"
  )
  p_rem_set.add_argument("service", help="Service ID")
  p_rem_set.add_argument("set", help="Set ID")
  p_rem_set.add_argument("form_id", help="Form ID")

  # update-form
  p_up_form = subparsers.add_parser(
      "update-form", help="Update form metadata in the database"
  )
  p_up_form.add_argument("form_id", help="Form ID")
  p_up_form.add_argument("--label", help="Form title")
  p_up_form.add_argument("--url", help="Default primary URL")
  p_up_form.add_argument("--authority", help="Authority name")
  p_up_form.add_argument(
      "--jurisdiction", help="Country ISO or MULTI", dest="jurisdiction"
  )
  p_up_form.add_argument("--notes", help="Form notes")
  p_up_form.add_argument(
      "--status", choices=["active", "changed", "retired"], help="Status"
  )

  # create-form
  p_cr_form = subparsers.add_parser("create-form", help="Create a new form")
  p_cr_form.add_argument("--id", required=True, help="Form slug ID")
  p_cr_form.add_argument("--label", required=True, help="Title")
  p_cr_form.add_argument("--url", required=True, help="HTTPS primary URL")
  p_cr_form.add_argument("--authority", help="Authority")
  p_cr_form.add_argument("--jurisdiction", default="MULTI", help="Jurisdiction")
  p_cr_form.add_argument("--notes", help="Notes")
  p_cr_form.add_argument("--sets", help="Comma-separated service/set pairs")

  args = parser.parse_args()

  try:
    if args.command == "status":
      cmd_status(args)
    elif args.command == "list-sets":
      cmd_list_sets(args)
    elif args.command == "get-set":
      cmd_get_set(args)
    elif args.command == "get-form":
      cmd_get_form(args)
    elif args.command == "add-link":
      cmd_add_link(args)
    elif args.command == "remove-link":
      cmd_remove_link(args)
    elif args.command == "add-to-set":
      cmd_add_to_set(args)
    elif args.command == "remove-from-set":
      cmd_remove_from_set(args)
    elif args.command == "update-form":
      cmd_update_form(args)
    elif args.command == "create-form":
      cmd_create_form(args)
  except Exception as e:
    print(f"Error: {e}", file=sys.stderr)
    sys.exit(1)


if __name__ == "__main__":
  main()
