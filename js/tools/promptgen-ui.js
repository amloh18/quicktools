/* ============================================================
   QuickDoc / QuikTools — Prompt Generator
   Turns any idea into a detailed prompt for any category.
   Every verb, noun and setting in the result is an inline
   dropdown: click it to pick another word.
   No network calls. Everything runs in this browser tab.
   ============================================================ */
'use strict';

const PromptGenUI = (function () {
  const esc = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const ic = (name) => (typeof icon === 'function' ? icon(name) : '');
  const say = (msg, kind) => { if (typeof toast === 'function') toast(msg, kind); };

  const STOPWORDS = new Set(('a an the of in on at for to with about from by into over under and or but as is are was were be been being that this these those it its my your our their his her they we you i me him them while when where who which what how why very more most some any each every all both no not than then so if up down out off again just also only like through across around behind before after during near against between within without via per can could should would will may might must do does did done have has had').split(' '));

  const ADJECTIVES = new Set(('beautiful cinematic realistic photorealistic professional detailed modern simple best new old big small large tiny giant young dark bright happy sad little long short red blue green yellow white black grey gray brown silver gold orange purple pink warm cold soft hard fast slow high low good great stunning epic cute funny minimalist vibrant moody dramatic futuristic cozy rustic luxury premium clean bold fresh digital analog handmade detailed raw primary secondary main key core basic advanced beginner intermediate expert daily weekly monthly annual personal private public social local global remote online offline real fake tropical snowy rainy sunny golden wooden glass metal paper hot iced sweet spicy healthy easy quick ultimate complete full empty open closed angry powerful strong clear light heavy deep shallow wide narrow close far abstract geometric organic elegant playful calm intense subtle natural artificial traditional antique vintage retro modern cyberpunk fantasy sci-fi surreal colorful monochrome pastel neon').split(' '));

  const DETERMINERS = new Set(['a', 'an', 'the', 'this', 'that', 'these', 'those', 'my', 'your', 'our', 'their', 'his', 'her', 'its', 'some', 'any', 'each', 'every']);
  const PRONOUNS = new Set(['i', 'you', 'we', 'they', 'he', 'she', 'it', 'who', 'that', 'which', 'please']);
  const MODALS = new Set(['will', 'can', 'could', 'should', 'would', 'may', 'might', 'must', 'to', 'let', 'lets', "let's"]);

  const VERB_ALTS = {
    stand: ['stand', 'walk', 'run', 'sit', 'lean', 'pose'],
    walk: ['walk', 'stand', 'stroll', 'run', 'turn', 'pose'],
    run: ['run', 'walk', 'sprint', 'jog', 'move', 'stand'],
    sit: ['sit', 'stand', 'lean', 'crouch', 'rest', 'wait'],
    lean: ['lean', 'stand', 'sit', 'turn', 'look', 'pose'],
    pose: ['pose', 'stand', 'turn', 'lean', 'smile', 'look'],
    look: ['look', 'gaze', 'stare', 'glance', 'smile', 'turn'],
    gaze: ['gaze', 'look', 'stare', 'watch', 'glance', 'smile'],
    watch: ['watch', 'look', 'gaze', 'observe', 'follow', 'study'],
    smile: ['smile', 'laugh', 'look', 'wave', 'pose', 'stand'],
    wave: ['wave', 'smile', 'move', 'gesture', 'dance', 'turn'],
    dance: ['dance', 'spin', 'move', 'sway', 'jump', 'pose'],
    spin: ['spin', 'turn', 'twirl', 'rotate', 'swirl', 'move'],
    jump: ['jump', 'leap', 'run', 'dance', 'stand', 'float'],
    hold: ['hold', 'carry', 'raise', 'lift', 'touch', 'open'],
    carry: ['carry', 'hold', 'wear', 'bring', 'lift', 'pull'],
    wear: ['wear', 'carry', 'hold', 'drape', 'shine', 'flutter'],
    open: ['open', 'raise', 'turn', 'lift', 'hold', 'close'],
    glow: ['glow', 'shine', 'sparkle', 'flicker', 'reflect', 'shimmer'],
    shine: ['shine', 'glow', 'sparkle', 'reflect', 'shimmer', 'gleam'],
    fall: ['fall', 'drift', 'float', 'pour', 'swirl', 'settle'],
    pour: ['pour', 'fall', 'stream', 'splash', 'drip', 'flow'],
    float: ['float', 'drift', 'fly', 'hang', 'swirl', 'glide'],
    fly: ['fly', 'soar', 'glide', 'hover', 'drift', 'circle'],
    drift: ['drift', 'float', 'move', 'glide', 'sway', 'roll'],
    rise: ['rise', 'climb', 'float', 'lift', 'drift', 'grow'],
    cross: ['cross', 'walk', 'move', 'turn', 'pass', 'step'],
    step: ['step', 'move', 'walk', 'turn', 'pause', 'gesture'],
    slide: ['slide', 'drift', 'move', 'glide', 'sweep', 'brush'],
    sweep: ['sweep', 'brush', 'drift', 'slide', 'move', 'flow'],
    settle: ['settle', 'rest', 'land', 'stop', 'pause', 'gather'],
    write: ['write', 'draft', 'create', 'compose', 'prepare', 'craft'],
    create: ['create', 'make', 'build', 'design', 'produce', 'draft'],
    make: ['make', 'create', 'build', 'craft', 'produce', 'design'],
    build: ['build', 'create', 'design', 'develop', 'assemble', 'code'],
    design: ['design', 'create', 'sketch', 'draft', 'build', 'plan'],
    generate: ['generate', 'create', 'produce', 'write', 'build', 'draft'],
    draft: ['draft', 'write', 'create', 'outline', 'prepare', 'shape'],
    plan: ['plan', 'outline', 'design', 'map', 'structure', 'arrange'],
    compose: ['compose', 'write', 'create', 'arrange', 'produce', 'score'],
    explain: ['explain', 'describe', 'outline', 'clarify', 'show', 'teach'],
    describe: ['describe', 'explain', 'detail', 'outline', 'show', 'present'],
    summarize: ['summarize', 'condense', 'outline', 'recap', 'shorten', 'distill'],
    promote: ['promote', 'advertise', 'launch', 'market', 'showcase', 'present'],
    analyze: ['analyze', 'review', 'examine', 'evaluate', 'assess', 'compare'],
    teach: ['teach', 'explain', 'train', 'guide', 'show', 'introduce'],
    compare: ['compare', 'contrast', 'evaluate', 'weigh', 'match', 'balance'],
    outline: ['outline', 'list', 'map', 'sketch', 'structure', 'plan'],
    list: ['list', 'outline', 'name', 'rank', 'summarize', 'group'],
    launch: ['launch', 'promote', 'introduce', 'announce', 'release', 'publish'],
    develop: ['develop', 'build', 'create', 'design', 'improve', 'shape'],
    code: ['code', 'build', 'program', 'implement', 'write', 'develop'],
    debug: ['debug', 'fix', 'test', 'refactor', 'inspect', 'trace'],
    refactor: ['refactor', 'improve', 'clean up', 'simplify', 'restructure', 'optimize'],
    optimize: ['optimize', 'improve', 'simplify', 'refine', 'speed up', 'polish'],
    fix: ['fix', 'repair', 'correct', 'resolve', 'patch', 'improve'],
    draw: ['draw', 'sketch', 'paint', 'illustrate', 'render', 'design'],
    paint: ['paint', 'draw', 'illustrate', 'render', 'sketch', 'color'],
    photograph: ['photograph', 'capture', 'shoot', 'frame', 'record', 'film'],
    film: ['film', 'shoot', 'record', 'capture', 'direct', 'frame'],
    record: ['record', 'capture', 'film', 'shoot', 'save', 'track'],
    produce: ['produce', 'create', 'make', 'generate', 'develop', 'arrange'],
    highlight: ['highlight', 'showcase', 'emphasize', 'feature', 'show', 'stress'],
    feature: ['feature', 'showcase', 'highlight', 'include', 'present', 'star'],
    include: ['include', 'add', 'feature', 'cover', 'provide', 'weave in'],
    lead: ['lead', 'open', 'start', 'begin', 'introduce', 'anchor'],
    start: ['start', 'begin', 'open', 'lead', 'launch', 'introduce'],
    finish: ['finish', 'end', 'close', 'conclude', 'wrap up', 'land'],
    end: ['end', 'finish', 'close', 'conclude', 'wrap up', 'resolve'],
    use: ['use', 'apply', 'follow', 'combine', 'keep', 'adopt'],
    keep: ['keep', 'maintain', 'hold', 'preserve', 'limit', 'balance'],
    add: ['add', 'include', 'layer', 'blend', 'mix', 'bring in'],
    layer: ['layer', 'add', 'blend', 'weave', 'stack', 'build'],
    mix: ['mix', 'blend', 'balance', 'layer', 'master', 'shape'],
    capture: ['capture', 'frame', 'shoot', 'photograph', 'record', 'film'],
    shoot: ['shoot', 'capture', 'film', 'frame', 'record', 'direct'],
    frame: ['frame', 'compose', 'shoot', 'capture', 'position', 'balance'],
    return: ['return', 'output', 'provide', 'produce', 'deliver', 'emit'],
    validate: ['validate', 'check', 'verify', 'test', 'sanitize', 'guard'],
    handle: ['handle', 'manage', 'catch', 'cover', 'resolve', 'absorb'],
    follow: ['follow', 'apply', 'use', 'match', 'meet', 'respect'],
    review: ['review', 'edit', 'proofread', 'check', 'refine', 'polish'],
    organize: ['organize', 'structure', 'build', 'shape', 'arrange', 'order'],
    track: ['track', 'log', 'record', 'monitor', 'manage', 'save'],
    work: ['work', 'study', 'read', 'write', 'plan', 'build'],
    study: ['study', 'learn', 'read', 'review', 'practice', 'research'],
    read: ['read', 'study', 'review', 'browse', 'scan', 'absorb'],
    move: ['move', 'drift', 'pan', 'glide', 'orbit', 'tilt'],
    turn: ['turn', 'move', 'rotate', 'look', 'step', 'pivot'],
    buildArrangement: ['build', 'layer', 'ease', 'flow', 'grow', 'open up'],
  };

  const IRREGULAR = {
    stand: { ing: 'standing', past: 'stood', third: 'stands' },
    run: { ing: 'running', past: 'ran', third: 'runs' },
    sit: { ing: 'sitting', past: 'sat', third: 'sits' },
    write: { ing: 'writing', past: 'wrote', third: 'writes' },
    build: { ing: 'building', past: 'built', third: 'builds' },
    make: { ing: 'making', past: 'made', third: 'makes' },
    hold: { ing: 'holding', past: 'held', third: 'holds' },
    wear: { ing: 'wearing', past: 'wore', third: 'wears' },
    fly: { ing: 'flying', past: 'flew', third: 'flies' },
    fall: { ing: 'falling', past: 'fell', third: 'falls' },
    rise: { ing: 'rising', past: 'rose', third: 'rises' },
    draw: { ing: 'drawing', past: 'drew', third: 'draws' },
    take: { ing: 'taking', past: 'took', third: 'takes' },
    give: { ing: 'giving', past: 'gave', third: 'gives' },
    see: { ing: 'seeing', past: 'saw', third: 'sees' },
    go: { ing: 'going', past: 'went', third: 'goes' },
    come: { ing: 'coming', past: 'came', third: 'comes' },
    begin: { ing: 'beginning', past: 'began', third: 'begins' },
    keep: { ing: 'keeping', past: 'kept', third: 'keeps' },
    sleep: { ing: 'sleeping', past: 'slept', third: 'sleeps' },
    swim: { ing: 'swimming', past: 'swam', third: 'swims' },
    ride: { ing: 'riding', past: 'rode', third: 'rides' },
    drive: { ing: 'driving', past: 'drove', third: 'drives' },
    speak: { ing: 'speaking', past: 'spoke', third: 'speaks' },
    think: { ing: 'thinking', past: 'thought', third: 'thinks' },
    know: { ing: 'knowing', past: 'knew', third: 'knows' },
    find: { ing: 'finding', past: 'found', third: 'finds' },
    choose: { ing: 'choosing', past: 'chose', third: 'chooses' },
    send: { ing: 'sending', past: 'sent', third: 'sends' },
    spend: { ing: 'spending', past: 'spent', third: 'spends' },
    teach: { ing: 'teaching', past: 'taught', third: 'teaches' },
    catch: { ing: 'catching', past: 'caught', third: 'catches' },
    buy: { ing: 'buying', past: 'bought', third: 'buys' },
    bring: { ing: 'bringing', past: 'brought', third: 'brings' },
    put: { ing: 'putting', past: 'put', third: 'puts' },
    set: { ing: 'setting', past: 'set', third: 'sets' },
    cut: { ing: 'cutting', past: 'cut', third: 'cuts' },
    hit: { ing: 'hitting', past: 'hit', third: 'hits' },
    let: { ing: 'letting', past: 'let', third: 'lets' },
    show: { ing: 'showing', past: 'showed', third: 'shows' },
    try: { ing: 'trying', past: 'tried', third: 'tries' },
    study: { ing: 'studying', past: 'studied', third: 'studies' },
    carry: { ing: 'carrying', past: 'carried', third: 'carries' },
    cry: { ing: 'crying', past: 'cried', third: 'cries' },
    laugh: { ing: 'laughing', past: 'laughed', third: 'laughs' },
    smile: { ing: 'smiling', past: 'smiled', third: 'smiles' },
    dance: { ing: 'dancing', past: 'danced', third: 'dances' },
    compose: { ing: 'composing', past: 'composed', third: 'composes' },
    lead: { ing: 'leading', past: 'led', third: 'leads' },
    feed: { ing: 'feeding', past: 'fed', third: 'feeds' },
    feel: { ing: 'feeling', past: 'felt', third: 'feels' },
    leave: { ing: 'leaving', past: 'left', third: 'leaves' },
  };

  const AMBIGUOUS_VERB_BASES = new Set(('work study plan design code post email report film photograph paint launch feature highlight layer mix frame return handle set open end start finish lead read review show move turn light glow form test focus travel support copy change use track').split(' '));
  const DOUBLE_FINAL = new Set(('run sit swim stop plan set put cut hit let get begin spin drop shop clap tap wrap drag grin chat jog hug nod pat rub sip skip slip snap step swing stir trim win dig ban pin tan refer occur prefer admit permit regret compel').split(' '));

  const NOUN_ALTS = {
    girl: ['girl', 'woman', 'child', 'couple', 'student', 'dancer'],
    woman: ['woman', 'girl', 'person', 'model', 'artist', 'traveler'],
    man: ['man', 'boy', 'person', 'traveler', 'worker', 'photographer'],
    boy: ['boy', 'man', 'child', 'student', 'player', 'traveler'],
    person: ['person', 'woman', 'man', 'child', 'traveler', 'artist'],
    people: ['people', 'crowd', 'friends', 'family', 'travelers', 'locals'],
    child: ['child', 'kid', 'girl', 'boy', 'student', 'toddler'],
    couple: ['couple', 'friends', 'family', 'newlyweds', 'travelers'],
    rain: ['rain', 'drizzle', 'mist', 'downpour', 'storm', 'snow'],
    drizzle: ['drizzle', 'rain', 'mist', 'shower', 'downpour', 'fog'],
    cloud: ['cloud', 'mist', 'fog', 'storm cloud', 'haze', 'sky'],
    clouds: ['clouds', 'mist', 'fog', 'storm clouds', 'haze', 'clear sky'],
    storm: ['storm', 'rain', 'thunderstorm', 'drizzle', 'wind', 'hail'],
    mist: ['mist', 'fog', 'drizzle', 'haze', 'steam', 'spray'],
    fog: ['fog', 'mist', 'haze', 'clouds', 'smoke', 'drizzle'],
    snow: ['snow', 'rain', 'sleet', 'frost', 'hail', 'ice'],
    wind: ['wind', 'breeze', 'gust', 'storm', 'air', 'swirl'],
    water: ['water', 'rain', 'puddle', 'stream', 'waves', 'ripples'],
    sea: ['sea', 'ocean', 'lake', 'river', 'waves', 'shore'],
    ocean: ['ocean', 'sea', 'lake', 'waves', 'coast', 'shore'],
    lake: ['lake', 'river', 'pond', 'sea', 'ocean', 'reservoir'],
    river: ['river', 'stream', 'lake', 'creek', 'ocean', 'waterfall'],
    mountain: ['mountain', 'hill', 'cliff', 'valley', 'peak', 'ridge'],
    mountains: ['mountains', 'hills', 'cliffs', 'valley', 'peaks', 'ridges'],
    forest: ['forest', 'woods', 'jungle', 'trees', 'park', 'grove'],
    tree: ['tree', 'forest', 'leaves', 'branch', 'palm', 'oak'],
    trees: ['trees', 'forest', 'leaves', 'branches', 'palms', 'woods'],
    flower: ['flower', 'blossom', 'rose', 'petal', 'plant', 'bouquet'],
    flowers: ['flowers', 'blossoms', 'petals', 'roses', 'garden', 'bouquet'],
    garden: ['garden', 'park', 'field', 'meadow', 'backyard', 'courtyard'],
    city: ['city', 'town', 'skyline', 'downtown', 'street', 'metropolis'],
    street: ['street', 'road', 'alley', 'sidewalk', 'path', 'avenue'],
    road: ['road', 'street', 'path', 'highway', 'lane', 'trail'],
    night: ['night', 'evening', 'dusk', 'twilight', 'midnight', 'dawn'],
    sky: ['sky', 'clouds', 'horizon', 'sunset', 'stars', 'twilight'],
    sunset: ['sunset', 'sunrise', 'golden hour', 'dusk', 'twilight', 'evening'],
    sunrise: ['sunrise', 'sunset', 'dawn', 'morning', 'golden hour', 'daybreak'],
    light: ['soft light', 'golden hour light', 'rim light', 'neon glow', 'window light', 'backlight'],
    lighting: ['soft overcast light', 'golden hour sunlight', 'dramatic rim light', 'neon glow', 'studio softbox light'],
    shadow: ['shadow', 'reflection', 'silhouette', 'highlight', 'contrast', 'shade'],
    shadows: ['shadows', 'reflections', 'silhouettes', 'highlights', 'contrast'],
    reflection: ['reflection', 'puddle', 'ripple', 'glow', 'shadow', 'highlight'],
    reflections: ['reflections', 'puddles', 'ripples', 'glow', 'shadows', 'highlights'],
    coffee: ['coffee', 'tea', 'latte', 'espresso', 'cold brew', 'cappuccino'],
    cup: ['cup', 'mug', 'glass', 'tumbler', 'can', 'carafe'],
    brand: ['brand', 'startup', 'studio', 'label', 'company', 'shop'],
    email: ['email', 'letter', 'message', 'newsletter', 'announcement', 'sequence'],
    campaign: ['campaign', 'launch', 'promotion', 'ad series', 'content series', 'push'],
    launch: ['launch', 'release', 'announcement', 'debut', 'promotion', 'campaign'],
    post: ['post', 'article', 'caption', 'newsletter', 'update', 'thread'],
    blog: ['blog post', 'article', 'guide', 'newsletter', 'essay', 'tutorial'],
    article: ['article', 'blog post', 'essay', 'guide', 'report', 'feature'],
    story: ['story', 'article', 'script', 'essay', 'narrative', 'feature'],
    script: ['script', 'screenplay', 'storyboard', 'dialogue', 'copy', 'code'],
    video: ['video', 'reel', 'short film', 'clip', 'montage', 'teaser'],
    reel: ['reel', 'video', 'short clip', 'montage', 'teaser', 'short film'],
    film: ['film', 'short film', 'movie', 'documentary', 'clip', 'feature'],
    scene: ['scene', 'shot', 'sequence', 'frame', 'moment', 'setting'],
    shot: ['shot', 'scene', 'frame', 'angle', 'close-up', 'wide shot'],
    track: ['track', 'song', 'beat', 'loop', 'soundtrack', 'piece'],
    song: ['song', 'track', 'melody', 'anthem', 'jingle', 'tune'],
    beat: ['beat', 'groove', 'loop', 'rhythm', 'bassline', 'pattern'],
    music: ['music', 'soundtrack', 'score', 'melody', 'soundscape', 'track'],
    code: ['code', 'script', 'function', 'module', 'app', 'program'],
    app: ['app', 'web app', 'tool', 'dashboard', 'script', 'platform'],
    python: ['Python', 'JavaScript', 'TypeScript', 'Go', 'Java', 'SQL'],
    expenses: ['expenses', 'income', 'transactions', 'receipts', 'budgets', 'payments'],
    expense: ['expense', 'income', 'transaction', 'receipt', 'budget', 'payment'],
    data: ['data', 'records', 'rows', 'entries', 'input', 'results'],
    function: ['function', 'helper', 'class', 'module', 'component', 'method'],
    report: ['report', 'summary', 'brief', 'analysis', 'memo', 'review'],
    deck: ['deck', 'pitch deck', 'presentation', 'slide deck', 'one-pager', 'brief'],
    plan: ['plan', 'roadmap', 'checklist', 'strategy', 'outline', 'playbook'],
    strategy: ['strategy', 'plan', 'roadmap', 'playbook', 'framework', 'approach'],
    lesson: ['lesson', 'mini-lesson', 'tutorial', 'study session', 'workshop', 'class'],
    course: ['course', 'lesson', 'workshop', 'study plan', 'tutorial', 'module'],
    product: ['product', 'service', 'app', 'offer', 'feature', 'tool'],
    customer: ['customer', 'audience', 'user', 'client', 'shopper', 'member'],
    customers: ['customers', 'audience', 'users', 'clients', 'shoppers', 'members'],
    audience: ['audience', 'readers', 'viewers', 'customers', 'learners', 'followers'],
    team: ['team', 'group', 'crew', 'department', 'squad', 'staff'],
    goal: ['goal', 'objective', 'target', 'outcome', 'milestone', 'mission'],
    work: ['work', 'project', 'task', 'role', 'jobs', 'career'],
    business: ['business', 'startup', 'company', 'brand', 'shop', 'enterprise'],
    fitness: ['fitness', 'wellness', 'training', 'workout', 'health', 'exercise'],
    beginners: ['beginners', 'students', 'newcomers', 'first-timers', 'kids', 'learners'],
    photosynthesis: ['photosynthesis', 'plant growth', 'cellular respiration', 'energy flow'],
    sneakers: ['sneakers', 'shoes', 'boots', 'headphones', 'watch', 'bag'],
    sneaker: ['sneaker', 'shoe', 'boot', 'headphone', 'watch', 'bag'],
    budget: ['budget', 'spending plan', 'forecast', 'cost plan', 'savings plan'],
    money: ['money', 'budget', 'cash flow', 'revenue', 'savings', 'costs'],
    traffic: ['traffic', 'visitors', 'clicks', 'leads', 'conversions', 'engagement'],
  };

  const CATEGORY_NOUN_FALLBACK = {
    photo: ['light', 'rain', 'clouds', 'street', 'window', 'sky', 'shadow', 'detail'],
    art: ['color', 'texture', 'shape', 'shadow', 'detail', 'background', 'light'],
    writing: ['idea', 'topic', 'example', 'detail', 'story', 'point', 'lesson'],
    marketing: ['benefit', 'feature', 'offer', 'story', 'proof', 'detail', 'audience'],
    code: ['data', 'input', 'output', 'result', 'record', 'request', 'error'],
    video: ['shot', 'scene', 'light', 'motion', 'frame', 'sound', 'detail'],
    music: ['melody', 'rhythm', 'chord', 'texture', 'mood', 'pulse', 'layer'],
    business: ['goal', 'metric', 'plan', 'risk', 'team', 'market', 'customer'],
    education: ['concept', 'example', 'practice', 'step', 'question', 'summary', 'skill'],
    general: ['idea', 'detail', 'example', 'step', 'point', 'result', 'goal'],
  };

  const VERB_FORMS = {};
  function verbForm(base, form) {
    if (form === 'base') return base;
    if (IRREGULAR[base] && IRREGULAR[base][form]) return IRREGULAR[base][form];
    if (form === 'ing') {
      if (/ie$/.test(base)) return base.slice(0, -2) + 'ying';
      if (/e$/.test(base) && !/ee$/.test(base)) return base.slice(0, -1) + 'ing';
      if (DOUBLE_FINAL.has(base)) return base + base.slice(-1) + 'ing';
      return base + 'ing';
    }
    if (form === 'past') {
      if (/e$/.test(base)) return base + 'd';
      if (/[^aeiou]y$/.test(base)) return base.slice(0, -1) + 'ied';
      if (DOUBLE_FINAL.has(base)) return base + base.slice(-1) + 'ed';
      return base + 'ed';
    }
    if (form === 'third') {
      if (/[^aeiou]y$/.test(base)) return base.slice(0, -1) + 'ies';
      if (/(s|x|z|ch|sh|o)$/.test(base)) return base + 'es';
      return base + 's';
    }
    return base;
  }
  Object.keys(VERB_ALTS).forEach((base) => {
    if (base === 'buildArrangement') return;
    ['base', 'ing', 'past', 'third'].forEach((form) => {
      const word = verbForm(base, form);
      if (word && !VERB_FORMS[word]) VERB_FORMS[word] = { base, form };
    });
  });

  function dedupeOptions(value, list) {
    const out = [];
    const seen = new Set();
    const add = (v) => {
      const s = String(v == null ? '' : v).trim();
      if (!s) return;
      const k = s.toLowerCase();
      if (seen.has(k)) return;
      seen.add(k);
      out.push(s);
    };
    add(value);
    (list || []).forEach(add);
    return out;
  }

  function verbOptions(value, info) {
    const alts = VERB_ALTS[info.base] || [info.base, 'create', 'build', 'show', 'change'];
    return dedupeOptions(value, alts.map((base) => verbForm(base, info.form))).slice(0, 7);
  }

  function nounOptions(value, category) {
    const key = String(value || '').toLowerCase().replace(/’/g, "'").replace(/[^a-z0-9'-]/g, '');
    let alts = NOUN_ALTS[key];
    if (!alts && key.endsWith('s') && NOUN_ALTS[key.slice(0, -1)]) {
      alts = NOUN_ALTS[key.slice(0, -1)];
    }
    if (!alts && key.endsWith('es') && NOUN_ALTS[key.slice(0, -2)]) {
      alts = NOUN_ALTS[key.slice(0, -2)];
    }
    return dedupeOptions(value, alts || CATEGORY_NOUN_FALLBACK[category] || CATEGORY_NOUN_FALLBACK.general).slice(0, 7);
  }

  function detectVerb(lower, prev) {
    const info = VERB_FORMS[lower];
    if (!info) return null;
    if (DETERMINERS.has(prev)) return null;
    const isAmbig = AMBIGUOUS_VERB_BASES.has(info.base);
    if (isAmbig && info.form !== 'ing' && info.form !== 'past') {
      if (!(PRONOUNS.has(prev) || MODALS.has(prev))) return null;
    }
    return info;
  }

  function isNounWord(lower, prev, next) {
    if (!lower) return false;
    if (STOPWORDS.has(lower) || ADJECTIVES.has(lower)) return false;
    if (NOUN_ALTS[lower]) return true;
    if (lower.length <= 2 || /^\d/.test(lower) || /ly$/.test(lower)) return false;
    const v = VERB_FORMS[lower];
    if (v) {
      if (DETERMINERS.has(prev)) return true;
      if (AMBIGUOUS_VERB_BASES.has(v.base)) return true;
      return false;
    }
    if (/^\d+(?:mm|kg|km|px|%)$/.test(lower)) return false;
    return true;
  }

  const CATEGORY_OPTIONS = [
    { id: 'auto', label: 'Auto detect', icon: 'sparkle' },
    { id: 'photo', label: 'Photo & image', icon: 'camera' },
    { id: 'art', label: 'Art & illustration', icon: 'palette' },
    { id: 'writing', label: 'Writing', icon: 'pen' },
    { id: 'marketing', label: 'Marketing', icon: 'bolt' },
    { id: 'code', label: 'Code & tech', icon: 'html' },
    { id: 'video', label: 'Video & film', icon: 'image' },
    { id: 'music', label: 'Music & audio', icon: 'sliders' },
    { id: 'business', label: 'Business', icon: 'briefcase' },
    { id: 'education', label: 'Education', icon: 'cap' },
    { id: 'general', label: 'General', icon: 'list' },
  ];
  const CATEGORY_LABELS = {};
  const CATEGORY_ICONS = {};
  CATEGORY_OPTIONS.forEach((c) => { CATEGORY_LABELS[c.id] = c.label; CATEGORY_ICONS[c.id] = c.icon; });

  const CATEGORY_RULES = [
    ['photo', /\b(photo(?:graph)?|portrait|wallpaper|camera|lens|selfie|headshot|product shot|street photography|landscape photo|photoshoot)\b/i],
    ['art', /\b(illustration|drawing|sketch|painting|watercolor|anime|cartoon|concept art|logo|poster|artwork|pixel art|character design|cyberpunk|fantasy|sci-fi|surreal|comic)\b/i],
    ['video', /\b(video|reel|film|movie|shot|scene|storyboard|youtube|tiktok|short film|animation|drone shot|b-roll)\b/i],
    ['music', /\b(song|music|melody|soundtrack|audio|jingle|bgm|lo-fi|lofi|bpm|instrumental|hip-hop|beat)\b|\btrack\b(?=.*\b(?:music|song|loop|soundtrack|tempo|bpm|beat|mix|instrumental)\b)/i],
    ['marketing', /\b(marketing|campaign|ad|ads|advertis\w*|promo\w*|launch|brand|social media|seo|sales|landing page|funnel|newsletter|email blast)\b/i],
    ['business', /\b(pitch|deck|strategy|business plan|startup|proposal|roadmap|business|finance|budget|swot|market analysis|report|revenu\w*|startup)\b/i],
    ['education', /\b(lesson|teach|learn|study|course|quiz|worksheet|tutorial|explain|student|exam|class|beginner|beginners)\b/i],
    ['code', /\b(code|coding|function|script|app|api|python|javascript|typescript|react|node|sql|html|css|java|golang|debug|bug|algorithm|program|component|database)\b/i],
    ['writing', /\b(blog|article|essay|email|newsletter|story|letter|caption|summary|copy|content|paragraph|rewrite|proofread|grammar|poem|poetry|speech|review|bio|resume)\b/i],
  ];
  const VISUAL_SCENE = /\b(girl|woman|man|boy|child|kid|cat|dog|dragon|city|street|rain|sunset|sunrise|mountain|forest|beach|sky|night|portrait|cabin|garden|lake|river|ocean|desert|snow|road|bridge|market|cafe|kitchen|room|window|flower|bird|horse|robot)\b/i;

  function cleanQuery(raw) {
    return String(raw == null ? '' : raw)
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^["'“”]+|["'“”]+$/g, '')
      .replace(/[.!?]+$/g, '')
      .trim();
  }

  function detectCategory(raw) {
    const text = cleanQuery(raw);
    if (!text) return 'photo';
    for (const [cat, re] of CATEGORY_RULES) {
      if (re.test(text)) return cat;
    }
    if (VISUAL_SCENE.test(text)) return 'photo';
    return 'general';
  }

  const FOCUS_PATTERNS = {
    photo: /^(?:(?:a|an|the)\s+)?(?:(?:cinematic|detailed|realistic|photorealistic|professional|digital|beautiful|epic|cute|stunning|close-up|wide-angle|product|portrait|street|landscape|macro|fashion|candid|studio)\s+)*(?:photo|photograph|picture|image|portrait|illustration|drawing|painting|artwork|render)\s+(?:of|showing|featuring)\s+/i,
    art: /^(?:(?:a|an|the)\s+)?(?:(?:cinematic|detailed|realistic|professional|digital|anime|watercolor|beautiful|epic|cute|stunning|concept|pixel|oil|ink)\s+)*(?:illustration|drawing|painting|artwork|render|concept\s+art|sketch|poster)\s+(?:of|showing|featuring)\s+/i,
    writing: /^(?:(?:a|an|the)\s+)?(?:(?:detailed|short|long|simple|professional|creative|engaging|funny|formal|informative|seo-friendly)\s+)*(?:blog\s+post|article|newsletter|guide|email|essay|caption|social\s+(?:post|caption)|report|story|script|letter|poem|speech|review)\s+(?:about|on|for|regarding|explaining|that\s+explains)\s+/i,
    marketing: /^(?:(?:a|an|the)\s+)?(?:(?:detailed|short|long|simple|professional|creative|engaging|funny|formal|informative|launch|promotional|product|brand|social\s+media|marketing|email|advertising)\s+)*(?:campaign|email|post|message|ad|sequence|promotion|copy|announcement)\s+(?:for|about|to\s+promote|promoting|announcing)\s+/i,
    code: /^(?:(?:a|an|the)\s+)?(?:(?:clean|simple|small|complete|production-ready|python|javascript|typescript|react|node(?:\.js)?|go|java|html|css|sql)\s+)*(?:code|script|program|function|app|tool|api|module|component|query)\s+(?:for|to)\s+/i,
    video: /^(?:(?:a|an|the)\s+)?(?:(?:short|cinematic|travel|social|product|documentary|animated|epic|detailed)\s+)*(?:video|reel|film|clip|montage|teaser)\s+(?:about|of|showing|featuring|in)\s+/i,
    music: /^(?:(?:a|an|the)\s+)?(?:(?:short|long|cinematic|lo-fi|lofi|ambient|upbeat|indie|pop|rock|jazz|electronic|hip-hop|hip hop|study|relaxing|calm|epic)\s+)*(?:track|song|beat|music|soundtrack|loop|melody)\s+(?:about|for|inspired\s+by|with|to)\s+/i,
    business: /^(?:(?:a|an|the)\s+)?(?:(?:detailed|short|simple|professional|pitch|slide|business|marketing|sales|product|startup)\s+)*(?:deck|presentation|plan|report|proposal|strategy|roadmap|brief|memo|analysis)\s+(?:for|about|on)\s+/i,
    education: /^(?:(?:a|an|the)\s+)?(?:(?:detailed|short|simple|professional|lesson|study|complete)\s+)*(?:plan|guide|tutorial|quiz|worksheet|explanation|course|lesson)\s+(?:on|about|for|to\s+teach|explaining|that\s+teaches)\s+/i,
    general: /^(?:(?:a|an|the)\s+)?(?:(?:detailed|short|simple|professional|complete|practical)\s+)*(?:checklist|plan|guide|brief|outline|framework|strategy|roadmap|summary|template)\s+(?:for|about|on|to)\s+/i,
  };

  function buildFocus(raw, category) {
    let q = cleanQuery(raw);
    q = q.replace(/^(?:please\s+|can you\s+|could you\s+)?(?:generate|create|make|write|draft|build|design|produce|compose|plan|film|paint|draw|explain|teach|describe|summarize|code|give\s+me)\s+(?:me\s+)?(?:(?:a|an|the|some)\s+)?/i, '');
    q = q.replace(/^(?:(?:detailed|creative|professional|short|long|simple|engaging)\s+)*prompt\s*(?:for|about|to|on)?\s*/i, '');
    const re = FOCUS_PATTERNS[category];
    if (re) {
      const next = q.replace(re, '');
      if (next.trim()) q = next;
    }
    q = q.replace(/^(?:about|on|for|to|of)\s+/i, '');
    return cleanQuery(q) || cleanQuery(raw);
  }

  function Builder(category) {
    this.category = category;
    this.segments = [];
    this.slots = [];
  }
  Builder.prototype.text = function (t) {
    if (!t) return this;
    const last = this.segments[this.segments.length - 1];
    if (last && last.type === 'text') last.text += t;
    else this.segments.push({ type: 'text', text: t });
    return this;
  };
  Builder.prototype.slot = function (kind, value, options, title) {
    const idx = this.slots.length;
    let opts = dedupeOptions(value, options || []);
    if (opts.length < 2) opts = dedupeOptions(value, CATEGORY_NOUN_FALLBACK[this.category] || CATEGORY_NOUN_FALLBACK.general);
    this.slots.push({ index: idx, kind, value: String(value), options: opts, title: title || ('Click to change ' + kind) });
    this.segments.push({ type: 'slot', slot: idx });
    return this;
  };
  Builder.prototype.verb = function (value, options) { return this.slot('verb', value, options, 'Click to change verb'); };
  Builder.prototype.noun = function (value, options) { return this.slot('noun', value, options, 'Click to change noun'); };
  Builder.prototype.spec = function (value, options) { return this.slot('spec', value, options, 'Click to change setting'); };

  function addQuery(b, text, category) {
    const chunks = String(text || '').match(/[A-Za-z0-9][A-Za-z0-9'’\-]*|[^A-Za-z0-9]+/g) || [];
    const words = chunks.filter((c) => /^[A-Za-z0-9]/.test(c));
    let wi = 0;
    let prev = '';
    chunks.forEach((chunk) => {
      if (!/^[A-Za-z0-9]/.test(chunk)) { b.text(chunk); return; }
      const lower = chunk.toLowerCase().replace(/’/g, "'");
      const next = wi + 1 < words.length ? words[wi + 1].toLowerCase() : '';
      const verb = detectVerb(lower, prev);
      if (verb) {
        b.slot('verb', chunk, verbOptions(chunk, verb), 'Click to change verb');
      } else if (isNounWord(lower, prev, next)) {
        b.slot('noun', chunk, nounOptions(chunk, category), 'Click to change noun');
      } else {
        b.text(chunk);
      }
      prev = lower;
      wi++;
    });
    return b;
  }

  function detectPhotoStyle(raw) {
    if (/\bproduct\b/i.test(raw)) return 'product photo';
    if (/\b(portrait|headshot)\b/i.test(raw)) return 'portrait photo';
    if (/\bstreet\b/i.test(raw)) return 'street photo';
    if (/\blandscape\b/i.test(raw)) return 'landscape photo';
    if (/\bmacro\b/i.test(raw)) return 'macro photo';
    if (/\bfashion\b/i.test(raw)) return 'fashion photo';
    if (/\bwedding\b/i.test(raw)) return 'wedding photo';
    if (/\bcandid\b/i.test(raw)) return 'candid photo';
    return 'cinematic photo';
  }
  function detectArtStyle(raw) {
    if (/\bwatercolor\b/i.test(raw)) return 'watercolor illustration';
    if (/\banime\b/i.test(raw)) return 'anime key visual';
    if (/\b(ink|sketch)\b/i.test(raw)) return 'ink and marker drawing';
    if (/\bconcept art\b/i.test(raw)) return 'concept art piece';
    if (/\b(3d|render)\b/i.test(raw)) return '3D stylized render';
    if (/\b(pixel|pixel art)\b/i.test(raw)) return 'pixel art scene';
    if (/\b(oil|painting)\b/i.test(raw)) return 'oil painting';
    return 'digital illustration';
  }
  function detectWritingFormat(raw) {
    if (/\bblog\b/i.test(raw)) return 'blog post';
    if (/\barticle\b/i.test(raw)) return 'article';
    if (/\bnewsletter\b/i.test(raw)) return 'newsletter';
    if (/\bessay\b/i.test(raw)) return 'essay';
    if (/\b(email|letter)\b/i.test(raw)) return 'email';
    if (/\b(caption|social)\b/i.test(raw)) return 'social caption';
    if (/\breport\b/i.test(raw)) return 'report';
    if (/\bstory\b/i.test(raw)) return 'short story';
    if (/\bscript\b/i.test(raw)) return 'script';
    if (/\bpoem|poetry\b/i.test(raw)) return 'poem';
    if (/\bspeech\b/i.test(raw)) return 'speech';
    if (/\breview\b/i.test(raw)) return 'review';
    if (/\bguide\b/i.test(raw)) return 'guide';
    return 'blog post';
  }
  function detectMarketingFormat(raw) {
    if (/\blaunch email\b/i.test(raw)) return 'launch email';
    if (/\bemail\b/i.test(raw)) return 'email campaign';
    if (/\bsocial media\b/i.test(raw)) return 'social media campaign';
    if (/\blanding page\b/i.test(raw)) return 'landing page copy';
    if (/\bad\b|\bads\b|\badvertising\b/i.test(raw)) return 'ad campaign';
    if (/\bpromo|promotion\b/i.test(raw)) return 'promotion campaign';
    return 'marketing campaign';
  }
  function detectLanguage(raw) {
    if (/\btypescript\b/i.test(raw)) return 'TypeScript';
    if (/\bjavascript\b/i.test(raw)) return 'JavaScript';
    if (/\breact\b/i.test(raw)) return 'React';
    if (/\bnode(?:\.js)?\b/i.test(raw)) return 'Node.js';
    if (/\bsql\b/i.test(raw)) return 'SQL';
    if (/\bhtml\b/i.test(raw)) return 'HTML/CSS';
    if (/\bjava\b/i.test(raw)) return 'Java';
    if (/\bgo\b|\bgolang\b/i.test(raw)) return 'Go';
    if (/\bpython\b/i.test(raw)) return 'Python';
    return 'Python';
  }
  function detectVideoStyle(raw) {
    if (/\btravel\b/i.test(raw)) return 'travel';
    if (/\bdocumentary\b/i.test(raw)) return 'documentary-style';
    if (/\bsocial|tiktok|youtube|instagram\b/i.test(raw)) return 'social-media';
    if (/\bproduct\b/i.test(raw)) return 'product showcase';
    if (/\banime|animated\b/i.test(raw)) return 'anime-inspired';
    return 'cinematic';
  }
  function detectMusicGenre(raw) {
    if (/\blo-?fi\b/i.test(raw)) return 'lo-fi hip-hop';
    if (/\borchestral|cinematic|epic\b/i.test(raw)) return 'cinematic orchestral';
    if (/\bambient|electronic\b/i.test(raw)) return 'ambient electronic';
    if (/\bpop\b/i.test(raw)) return 'upbeat pop';
    if (/\bjazz\b/i.test(raw)) return 'jazz fusion';
    if (/\bindie|folk\b/i.test(raw)) return 'indie folk';
    if (/\bhip-?hop|rap\b/i.test(raw)) return 'hip-hop';
    return 'lo-fi hip-hop';
  }
  function detectBusinessDeliverable(raw) {
    if (/\bpitch\b/i.test(raw)) return 'pitch deck';
    if (/\bdeck|presentation\b/i.test(raw)) return 'presentation';
    if (/\bbusiness plan\b/i.test(raw)) return 'business plan';
    if (/\bproposal\b/i.test(raw)) return 'one-page proposal';
    if (/\bmarket analysis\b/i.test(raw)) return 'market analysis';
    if (/\broadmap\b/i.test(raw)) return 'roadmap';
    if (/\breport\b/i.test(raw)) return 'executive report';
    return 'strategy brief';
  }
  function detectEducationDeliverable(raw) {
    if (/\bquiz\b/i.test(raw)) return 'quiz';
    if (/\bworksheet\b/i.test(raw)) return 'worksheet';
    if (/\bstudy guide\b/i.test(raw)) return 'study guide';
    if (/\btutorial\b/i.test(raw)) return 'tutorial';
    if (/\bexplain|explanation\b/i.test(raw)) return 'step-by-step explanation';
    return 'lesson plan';
  }
  function detectGeneralFormat(raw) {
    if (/\bchecklist\b/i.test(raw)) return 'checklist';
    if (/\bplan\b/i.test(raw)) return 'plan';
    if (/\boutline\b/i.test(raw)) return 'outline';
    if (/\bbrief\b/i.test(raw)) return 'brief';
    if (/\bframework\b/i.test(raw)) return 'framework';
    if (/\bguide\b/i.test(raw)) return 'guide';
    return 'guide';
  }

  function buildPhoto(b, q, raw) {
    b.text('A ');
    b.noun(detectPhotoStyle(raw), ['cinematic photo', 'editorial photo', 'candid photo', 'portrait photo', 'product photo', 'street photo', 'close-up photo', 'wide-angle photo']);
    b.text(' of ');
    addQuery(b, q, 'photo');
    b.text('. Photo clicked on a ');
    b.spec('35mm', ['24mm', '35mm', '50mm', '85mm', '100mm', '135mm']);
    b.text(' lens at ');
    b.spec('f/1.8', ['f/1.4', 'f/1.8', 'f/2.8', 'f/4', 'f/8']);
    b.text(', with ');
    b.noun('shallow depth of field', ['shallow depth of field', 'deep focus', 'soft bokeh background', 'tack-sharp focus', 'natural lens blur']);
    b.text(', ');
    b.noun('soft overcast lighting', ['soft overcast lighting', 'golden hour sunlight', 'dramatic rim lighting', 'cool neon glow', 'studio softbox lighting', 'warm window light']);
    b.text(', ');
    b.noun('natural wet reflections', ['natural wet reflections', 'glossy street reflections', 'subtle lens flare', 'drifting mist', 'clean soft shadows']);
    b.text(', and ');
    b.noun('muted teal and amber tones', ['muted teal and amber tones', 'warm cinematic tones', 'natural true-to-life colors', 'high-contrast monochrome', 'pastel film tones']);
    b.text('. ');
    b.verb('Captured', ['Captured', 'Photographed', 'Shot', 'Framed', 'Recorded']);
    b.text(' in ');
    b.noun('sharp focus', ['sharp focus', 'soft focus', 'crisp detail', 'natural focus']);
    b.text(' with ');
    b.noun('fine textures', ['fine textures', 'subtle film grain', 'realistic surface detail', 'crisp fabric detail']);
    b.text(', ');
    b.noun('balanced composition', ['balanced composition', 'rule-of-thirds framing', 'centered composition', 'dynamic low angle']);
    b.text(', ');
    b.spec('3:4', ['1:1', '3:4', '4:5', '9:16', '16:9']);
    b.text(' aspect ratio, and ');
    b.noun('high dynamic range', ['high dynamic range', 'natural color grading', 'film-like contrast', 'soft cinematic grading']);
    b.text('. Avoid ');
    b.noun('blurry details', ['blurry details', 'distorted faces', 'extra fingers', 'text and watermarks', 'harsh shadows']);
    b.text('.');
  }

  function buildArt(b, q, raw) {
    b.text('A detailed ');
    b.noun(detectArtStyle(raw), ['digital illustration', 'concept art piece', 'watercolor painting', 'ink and marker drawing', '3D stylized render', 'anime key visual', 'oil painting', 'pixel art scene']);
    b.text(' of ');
    addQuery(b, q, 'art');
    b.text('. Use ');
    b.noun('semi-realistic styling', ['semi-realistic styling', 'painterly textures', 'clean cel-shaded styling', 'bold graphic styling', 'soft storybook styling']);
    b.text(', ');
    b.noun('a vibrant teal and coral palette', ['a vibrant teal and coral palette', 'a muted earthy palette', 'a neon cyberpunk palette', 'a warm sunset palette', 'a monochrome ink palette', 'a pastel dream palette']);
    b.text(', and ');
    b.noun('dramatic rim lighting', ['dramatic rim lighting', 'soft diffused lighting', 'golden hour backlight', 'moody low-key lighting', 'glowing neon accents']);
    b.text('. ');
    b.verb('Layer', ['Layer', 'Blend', 'Build', 'Balance']);
    b.text(' ');
    b.noun('intricate background details', ['intricate background details', 'clean negative space', 'atmospheric depth', 'rich environmental storytelling']);
    b.text(' with ');
    b.noun('confident linework', ['confident linework', 'fine ink lines', 'soft brush strokes', 'crisp geometric shapes']);
    b.text(' and ');
    b.noun('subtle texture', ['subtle texture', 'paper grain', 'paint splatter', 'dappled highlights']);
    b.text(', then frame it as a ');
    b.spec('4:5', ['1:1', '3:4', '4:5', '9:16', '16:9']);
    b.text(' composition with ');
    b.noun('a clear focal point', ['a clear focal point', 'a strong central subject', 'a dynamic diagonal flow', 'a balanced foreground and background']);
    b.text(' and ');
    b.noun('rich color contrast', ['rich color contrast', 'harmonious values', 'soft atmospheric depth', 'bold shape separation']);
    b.text('.');
  }

  function buildWriting(b, q, raw) {
    b.verb('Write', ['Write', 'Draft', 'Create', 'Compose', 'Prepare']);
    b.text(' a detailed ');
    b.noun(detectWritingFormat(raw), ['blog post', 'article', 'newsletter', 'guide', 'email', 'essay', 'social caption', 'report', 'short story', 'script', 'poem', 'speech', 'review']);
    b.text(' about ');
    addQuery(b, q, 'writing');
    b.text('. Address ');
    b.noun('general readers', ['general readers', 'busy professionals', 'students', 'small business owners', 'first-time customers', 'curious beginners']);
    b.text(' in a ');
    b.noun('friendly and confident tone', ['friendly and confident tone', 'formal and authoritative tone', 'warm conversational tone', 'persuasive and energetic tone', 'simple and clear tone']);
    b.text('. Open with a ');
    b.noun('compelling hook', ['compelling hook', 'surprising question', 'bold statistic', 'short personal story', 'clear problem statement']);
    b.text(', then ');
    b.verb('organize', ['organize', 'structure', 'build', 'shape']);
    b.text(' the ideas with ');
    b.noun('short paragraphs and subheadings', ['short paragraphs and subheadings', 'a numbered list', 'a step-by-step outline', 'a problem-solution flow', 'clear sections with bold labels']);
    b.text('. Include ');
    b.noun('concrete examples', ['concrete examples', 'real-life examples', 'quick data points', 'a short case study', 'practical scenarios']);
    b.text(', ');
    b.verb('explain', ['explain', 'describe', 'cover', 'clarify']);
    b.text(' each key point in plain English, and end with a ');
    b.noun('clear call to action', ['clear call to action', 'summary takeaway', 'next step', 'memorable closing line']);
    b.text('. Keep it around ');
    b.spec('600 words', ['150 words', '300 words', '600 words', '1000 words', '1500 words']);
    b.text(', use a ');
    b.noun('clear and engaging style', ['clear and engaging style', 'SEO-friendly style', 'storytelling style', 'journalistic style', 'simple and direct style']);
    b.text(', and proofread for ');
    b.noun('grammar and flow', ['grammar and flow', 'clarity and accuracy', 'tone and readability', 'structure and pacing']);
    b.text('.');
  }

  function buildMarketing(b, q, raw) {
    b.verb('Create', ['Create', 'Write', 'Draft', 'Design', 'Produce']);
    b.text(' a detailed ');
    b.noun(detectMarketingFormat(raw), ['marketing campaign', 'launch email', 'email campaign', 'social media campaign', 'ad campaign', 'landing page copy', 'promotion campaign']);
    b.text(' for ');
    addQuery(b, q, 'marketing');
    b.text('. Target ');
    b.noun('busy professionals', ['busy professionals', 'young creatives', 'small business owners', 'existing customers', 'local shoppers', 'first-time buyers']);
    b.text(' with a ');
    b.noun('persuasive and friendly tone', ['persuasive and friendly tone', 'confident and energetic tone', 'warm conversational tone', 'premium and understated tone', 'urgent and direct tone']);
    b.text('. Lead with a ');
    b.noun('clear benefit', ['clear benefit', 'bold promise', 'relatable problem', 'strong hook', 'surprising fact']);
    b.text(', ');
    b.verb('highlight', ['highlight', 'showcase', 'emphasize', 'feature']);
    b.text(' the ');
    b.noun('main value', ['main value', 'unique selling point', 'core outcome', 'key feature']);
    b.text(', and support it with ');
    b.noun('social proof', ['social proof', 'customer reviews', 'real results', 'a short testimonial']);
    b.text('. Write ');
    b.spec('3 variations', ['1 version', '2 variations', '3 variations', '5 short variants']);
    b.text(' for ');
    b.noun('A/B testing', ['A/B testing', 'different channels', 'multiple audiences', 'social platforms']);
    b.text(', finish with a ');
    b.noun('strong call to action', ['strong call to action', 'urgent offer', 'clear next step', 'easy sign-up prompt']);
    b.text(', and follow ');
    b.noun('platform best practices', ['platform best practices', 'email best practices', 'short-form video best practices', 'conversion copywriting rules']);
    b.text('.');
  }

  function buildCode(b, q, raw) {
    const lang = detectLanguage(raw);
    b.verb('Write', ['Write', 'Create', 'Build', 'Generate', 'Refactor']);
    b.text(' clean, production-ready ');
    b.noun(lang, ['Python', 'JavaScript', 'TypeScript', 'React', 'Node.js', 'SQL', 'HTML/CSS', 'Go', 'Java']);
    b.text(' code for the task: ');
    addQuery(b, q, 'code');
    b.text('. Use ');
    b.noun('modular functions', ['modular functions', 'classes with clear interfaces', 'a small API layer', 'small reusable components', 'plain helper functions']);
    b.text(', ');
    b.verb('validate', ['validate', 'check', 'sanitize', 'verify']);
    b.text(' ');
    b.noun('all user input', ['all user input', 'request parameters', 'loaded records', 'API responses']);
    b.text(', and ');
    b.verb('handle', ['handle', 'cover', 'catch', 'manage']);
    b.text(' ');
    b.noun('invalid input', ['invalid input', 'missing fields', 'network errors', 'edge cases', 'empty data']);
    b.text(' without crashing. Return ');
    b.noun('structured output', ['structured output', 'a clean result object', 'readable console output', 'JSON data']);
    b.text(', follow ');
    b.noun('clear naming conventions', ['clear naming conventions', 'consistent code style', 'the existing project style', 'language best practices']);
    b.text(', and include a short usage example plus ');
    b.noun('unit tests', ['unit tests', 'example test cases', 'a test checklist', 'sample input and output']);
    b.text('.');
  }

  function buildVideo(b, q, raw) {
    b.verb('Create', ['Create', 'Direct', 'Film', 'Produce', 'Plan']);
    b.text(' a ');
    b.spec('30-second', ['15-second', '30-second', '60-second', '3-minute']);
    b.text(' ');
    b.noun(detectVideoStyle(raw), ['cinematic', 'documentary-style', 'social-media', 'travel', 'product showcase', 'anime-inspired']);
    b.text(' video about ');
    addQuery(b, q, 'video');
    b.text('. Open with a ');
    b.noun('wide establishing shot', ['wide establishing shot', 'close-up detail shot', 'slow push-in', 'dynamic tracking shot', 'over-the-shoulder shot']);
    b.text(', then ');
    b.verb('move', ['move', 'drift', 'pan', 'orbit', 'tilt']);
    b.text(' the camera with a ');
    b.noun('gentle handheld motion', ['gentle handheld motion', 'smooth gimbal glide', 'slow dolly movement', 'subtle drone orbit']);
    b.text('. Use a ');
    b.spec('35mm', ['24mm', '35mm', '50mm', '85mm']);
    b.text(' lens, ');
    b.noun('cinematic lighting', ['soft natural light', 'golden hour lighting', 'moody neon lighting', 'studio key light', 'dramatic backlight']);
    b.text(', and ');
    b.noun('ambient sound', ['ambient sound', 'soft background music', 'crisp voiceover', 'natural sound design']);
    b.text('. Keep the pacing ');
    b.noun('fast and engaging', ['fast and engaging', 'slow and atmospheric', 'steady and calm', 'upbeat and energetic']);
    b.text(', use ');
    b.spec('9:16', ['16:9', '9:16', '1:1', '4:5', '2.39:1']);
    b.text(' framing, add ');
    b.noun('clean cuts', ['clean cuts', 'match cuts', 'smooth transitions', 'speed ramps']);
    b.text(' on the beat, and end with a ');
    b.noun('memorable closing shot', ['memorable closing shot', 'clear call to action', 'brand logo reveal', 'strong final line']);
    b.text('.');
  }

  function buildMusic(b, q, raw) {
    b.verb('Compose', ['Compose', 'Produce', 'Write', 'Create', 'Arrange']);
    b.text(' a ');
    b.spec('2-minute', ['30-second', '60-second', '2-minute', '3-minute']);
    b.text(' ');
    b.noun(detectMusicGenre(raw), ['lo-fi hip-hop', 'cinematic orchestral', 'ambient electronic', 'upbeat pop', 'jazz fusion', 'indie folk', 'hip-hop']);
    b.text(' track inspired by ');
    addQuery(b, q, 'music');
    b.text('. Set the tempo to ');
    b.spec('85 BPM', ['70 BPM', '85 BPM', '100 BPM', '120 BPM', '140 BPM']);
    b.text(' in ');
    b.noun('a warm minor key', ['a warm minor key', 'a bright major key', 'a dreamy modal key', 'a moody pentatonic scale']);
    b.text(', with a ');
    b.noun('relaxed and reflective mood', ['relaxed and reflective mood', 'hopeful and uplifting mood', 'dark and tense mood', 'playful and energetic mood']);
    b.text('. Build the arrangement with ');
    b.noun('rhodes piano chords', ['rhodes piano chords', 'acoustic guitar loops', 'warm synth pads', 'plucked strings', 'soft drums']);
    b.text(', ');
    b.noun('a mellow bassline', ['a mellow bassline', 'a deep sub bass', 'a walking bassline', 'a simple kick pattern']);
    b.text(', and ');
    b.noun('vinyl crackle texture', ['vinyl crackle texture', 'airy reverb', 'soft percussion fills', 'subtle vocal chops']);
    b.text('. Start with a ');
    b.noun('sparse intro', ['sparse intro', 'soft pad intro', 'single-instrument intro', 'ambient fade-in']);
    b.text(', ');
    b.verb('build', ['build', 'layer', 'ease', 'flow']);
    b.text(' into the main ');
    b.noun('chorus', ['chorus', 'groove', 'melody', 'hook']);
    b.text(', add a ');
    b.noun('short bridge', ['short bridge', 'gentle breakdown', 'contrasting section', 'subtle key change']);
    b.text(', and finish with a ');
    b.noun('clean outro', ['clean outro', 'soft fade-out', 'final chord resolve', 'gentle loop-ready ending']);
    b.text('. Mix with ');
    b.noun('balanced stereo width', ['balanced stereo width', 'clear low end', 'warm analog saturation', 'clean dynamic range']);
    b.text(' and leave ');
    b.noun('headroom for mastering', ['headroom for mastering', 'space for vocals', 'room for a voiceover', 'a clean final master']);
    b.text('.');
  }

  function buildBusiness(b, q, raw) {
    b.verb('Create', ['Create', 'Write', 'Draft', 'Build', 'Design']);
    b.text(' a detailed ');
    b.noun(detectBusinessDeliverable(raw), ['pitch deck', 'presentation', 'business plan', 'one-page proposal', 'market analysis', 'roadmap', 'executive report', 'strategy brief']);
    b.text(' for ');
    addQuery(b, q, 'business');
    b.text('. Start with a ');
    b.noun('clear goal', ['clear goal', 'sharp problem statement', 'compelling vision', 'specific objective']);
    b.text(', define the ');
    b.noun('target audience', ['target audience', 'ideal customer', 'buyer persona', 'core market']);
    b.text(', and structure it as ');
    b.noun('a clear problem-solution narrative', ['a clear problem-solution narrative', 'a logical numbered outline', 'a short executive story', 'a data-backed argument']);
    b.text('. Include ');
    b.noun('market evidence', ['market evidence', 'customer insights', 'competitor analysis', 'validation data']);
    b.text(', a realistic ');
    b.noun('execution timeline', ['execution timeline', '90-day roadmap', 'budget breakdown', 'resource plan']);
    b.text(', key ');
    b.noun('success metrics', ['success metrics', 'KPIs', 'revenue targets', 'growth milestones']);
    b.text(', and main ');
    b.noun('risks', ['risks', 'assumptions', 'trade-offs', 'open questions']);
    b.text('. Keep the tone ');
    b.noun('confident and practical', ['confident and practical', 'formal and data-driven', 'concise and executive', 'persuasive and visionary']);
    b.text(', limit it to ');
    b.spec('8 slides', ['5 slides', '8 slides', '12 slides', '2 pages', '5 minutes']);
    b.text(', and end with a ');
    b.noun('clear decision', ['clear decision', 'specific next step', 'call to action', 'funding ask']);
    b.text('.');
  }

  function buildEducation(b, q, raw) {
    b.verb('Create', ['Create', 'Design', 'Write', 'Plan', 'Build']);
    b.text(' a detailed ');
    b.noun(detectEducationDeliverable(raw), ['lesson plan', 'study guide', 'tutorial', 'worksheet', 'quiz', 'step-by-step explanation']);
    b.text(' that teaches ');
    addQuery(b, q, 'education');
    b.text('. Set the level to ');
    b.noun('beginner', ['beginner', 'intermediate', 'advanced', 'high-school', 'college', 'professional']);
    b.text(', start with a ');
    b.noun('simple real-world example', ['simple real-world example', 'short warm-up question', 'clear learning goal', 'quick visual analogy']);
    b.text(', and ');
    b.verb('explain', ['explain', 'break down', 'walk through', 'introduce']);
    b.text(' ');
    b.noun('each concept', ['each concept', 'the core idea', 'every step', 'the key terms']);
    b.text(' in short, clear steps. Include ');
    b.noun('guided practice', ['guided practice', 'a worked example', 'a hands-on activity', 'a quick comparison']);
    b.text(', ');
    b.noun('common mistakes', ['common mistakes', 'check-for-understanding questions', 'memory tips', 'a mini challenge']);
    b.text(', and a ');
    b.noun('short recap', ['short recap', '5-question quiz', 'one-minute summary', 'reflection prompt']);
    b.text('. Keep the language ');
    b.noun('simple and encouraging', ['simple and encouraging', 'precise and academic', 'friendly and conversational', 'clear and practical']);
    b.text(', and use ');
    b.noun('clear headings', ['clear headings', 'numbered steps', 'short bullet points', 'a question-and-answer format']);
    b.text('.');
  }

  function buildGeneral(b, q, raw) {
    b.verb('Create', ['Create', 'Write', 'Build', 'Design', 'Generate']);
    b.text(' a detailed ');
    b.noun(detectGeneralFormat(raw), ['guide', 'plan', 'brief', 'outline', 'framework', 'checklist']);
    b.text(' for ');
    addQuery(b, q, 'general');
    b.text('. Start by ');
    b.verb('explaining', ['explaining', 'describing', 'clarifying', 'framing']);
    b.text(' the ');
    b.noun('context', ['context', 'goal', 'main idea', 'core problem']);
    b.text(', then organize the response into ');
    b.noun('clear sections', ['clear sections', 'short paragraphs', 'numbered steps', 'logical headings']);
    b.text(' with ');
    b.noun('practical examples', ['practical examples', 'concrete details', 'actionable steps', 'supporting facts']);
    b.text('. Include ');
    b.noun('key considerations', ['key considerations', 'likely risks', 'useful tips', 'important constraints']);
    b.text(', keep the tone ');
    b.noun('clear and practical', ['clear and practical', 'friendly and helpful', 'formal and concise', 'persuasive and confident']);
    b.text(', make it ');
    b.noun('specific and actionable', ['specific and actionable', 'easy to follow', 'well structured', 'detailed but concise']);
    b.text(', and end with ');
    b.noun('next steps', ['next steps', 'a short summary', 'clear recommendations', 'a checklist of actions']);
    b.text('.');
  }

  const BUILDERS = {
    photo: buildPhoto,
    art: buildArt,
    writing: buildWriting,
    marketing: buildMarketing,
    code: buildCode,
    video: buildVideo,
    music: buildMusic,
    business: buildBusiness,
    education: buildEducation,
    general: buildGeneral,
  };

  function normalizeResult(result) {
    result.segments.forEach((seg) => {
      if (seg.type === 'text') {
        seg.text = seg.text.replace(/\s{2,}/g, ' ').replace(/\s+([,.;:!?])/g, '$1');
      }
    });
    if (result.segments.length && result.segments[0].type === 'text') {
      result.segments[0].text = result.segments[0].text.replace(/^\s+/, '');
    }
    const last = result.segments[result.segments.length - 1];
    if (last && last.type === 'text') last.text = last.text.replace(/\s+$/, '');
  }

  function generate(rawQuery, categoryChoice) {
    const raw = cleanQuery(rawQuery);
    if (!raw) return null;
    const chosen = categoryChoice && categoryChoice !== 'auto' && BUILDERS[categoryChoice]
      ? categoryChoice
      : detectCategory(raw);
    const b = new Builder(chosen);
    const focus = buildFocus(raw, chosen);
    BUILDERS[chosen](b, focus, raw);
    if (b.segments[b.segments.length - 1] && b.segments[b.segments.length - 1].type === 'text') {
      const last = b.segments[b.segments.length - 1];
      if (!/[.!?]$/.test(last.text)) last.text += '.';
    }
    const result = { query: raw, category: chosen, autoDetected: !categoryChoice || categoryChoice === 'auto', segments: b.segments, slots: b.slots };
    normalizeResult(result);
    return result;
  }

  function plainText(result) {
    if (!result) return '';
    const raw = result.segments.map((seg) => (seg.type === 'text' ? seg.text : result.slots[seg.slot].value)).join('');
    return raw.replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim();
  }

  const engine = { generate, plainText, detectCategory, CATEGORY_LABELS, CATEGORY_OPTIONS };

  const SAMPLES = [
    { label: 'Photo · girl standing in rain', query: 'girl standing in rain' },
    { label: 'Writing · remote work blog post', query: 'write a blog post about remote work' },
    { label: 'Code · Python expense tracker', query: 'Python script to track expenses' },
    { label: 'Marketing · coffee brand launch', query: 'launch email for a coffee brand' },
    { label: 'Art · cyberpunk city at night', query: 'cyberpunk city at night' },
    { label: 'Video · Kyoto travel reel', query: 'travel reel in Kyoto' },
    { label: 'Music · lo-fi study beat', query: 'lo-fi study beat' },
    { label: 'Business · fitness app pitch deck', query: 'pitch deck for a fitness app' },
    { label: 'Education · photosynthesis for beginners', query: 'explain photosynthesis for beginners' },
  ];

  const state = {
    query: 'girl standing in rain',
    category: 'auto',
    result: null,
    openSlot: null,
    aiEnabled: false,
    aiBusy: false,
    aiMode: 'template',
    aiViewPref: 'ai',
    aiText: '',
    aiError: '',
    aiRun: 0,
  };
  let page = null;
  let queryEl = null;
  let wrapEl = null;
  let metaEl = null;
  let copyBtn = null;
  let runBtn = null;
  let stopBtn = null;
  let popEl = null;
  let ac = null;
  let copyTimer = null;
  let unsubAi = null;

  /* ---------------- Local AI prompt writer ---------------- */
  const AI_RULES = {
    photo: 'Write a text-to-image prompt for a photo generator. Describe the main subject, setting, action, mood, camera angle, lens, lighting, colour palette, composition, background, and image quality. Use one rich paragraph of comma-separated descriptive phrases and end with a recommended aspect ratio.',
    art: 'Write a text-to-image prompt for an illustration or artwork. Describe the subject, art style, medium, line work, colour palette, lighting, composition, mood, level of detail, and rendering quality. Use one rich paragraph of comma-separated descriptive phrases.',
    writing: 'Write an instruction prompt for a writing assistant. State the role, topic, target reader, tone, point of view, structure, length, must-cover points, and what to avoid. Use short labelled lines.',
    marketing: 'Write a prompt for a marketing copywriter. State the product, audience, goal, channel, tone, key benefits, offer, call to action, format, and length. Add a short list of things to avoid.',
    code: 'Write a prompt for a coding assistant. State the language, libraries, goal, inputs, outputs, validation, error handling, edge cases, performance needs, and acceptance tests. Ask for complete runnable code with short comments.',
    video: 'Write a prompt for a video or film generator. Describe the scene or shot list, camera movement, subject action, setting, lighting, colour grade, pacing, duration, aspect ratio, sound, and music mood.',
    music: 'Write a prompt for a music generator. State genre, mood, tempo in BPM, key, instruments, vocal type or instrumental, song structure, reference era, and production style.',
    business: 'Write a prompt for a business deliverable. State the goal, audience, format, required sections, key metrics or data, timeline, tone, and success criteria. Ask for clear headings and short paragraphs.',
    education: 'Write a teaching prompt. State the learner level, topic, learning objective, explanation steps, real-life examples, common mistakes, a quick check for understanding, and desired length.',
    general: 'Write a clear, detailed prompt. State the role the assistant should take, the task, context, constraints, output format, length, and quality bar. Remove vague wording.',
  };
  const AI_TOKENS = { writing: 640, code: 620, business: 560, marketing: 520, education: 520, video: 440, art: 400, general: 380, photo: 360, music: 340 };

  function buildAiSpec(query, result) {
    const cat = (result && result.category) || 'general';
    const label = CATEGORY_LABELS[cat] || 'General';
    const draft = plainText(result);
    const system = `You are an expert prompt engineer. Turn a rough idea into ONE polished, ready-to-paste prompt for ${label}. ${AI_RULES[cat] || AI_RULES.general} Keep every concrete detail from the user idea. Never answer the idea yourself. Return only the final prompt text with no title, notes, or Markdown fences.`;
    const prompt = `User idea: ${query}\n\nWrite the complete prompt now. Improve this rough draft and fix any awkward wording:\n${draft}`;
    return {
      system,
      prompt,
      maxTokens: AI_TOKENS[cat] || 380,
      temperature: 0.65,
      doSample: true,
      repetitionPenalty: 1.08,
    };
  }

  function cleanAiText(text) {
    return String(text || '')
      .replace(/^\s*```[a-z]*\s*/i, '').replace(/```\s*$/i, '')
      .replace(/^\s*(?:final prompt|improved prompt|polished prompt|prompt|output)\s*:\s*/i, '')
      .replace(/^["'`\u201c\u201d]+|["'`\u201c\u201d]+$/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function activeText() {
    if (state.aiMode === 'ai' && state.aiText) return state.aiText;
    return state.result ? plainText(state.result) : '';
  }

  function aiStatusText(snap) {
    if (!state.aiBusy) return '';
    let st = snap || null;
    if (!st) {
      try { st = window.LocalAI && typeof LocalAI.getState === 'function' ? LocalAI.getState() : null; } catch (err) { st = null; }
    }
    if (state.aiText) return 'Writing with local AI…';
    if (st && st.status === 'downloading') {
      const pct = Math.round(Number(st.progress) || 0);
      const mb = st.loadedMB ? ` · ${Math.round(st.loadedMB)}${st.totalMB ? '/' + Math.round(st.totalMB) : ''} MB` : '';
      return `Downloading local model once ${pct}%${mb}`;
    }
    if (st && st.status === 'thinking') return 'Loading local model into memory…';
    return 'Starting the local model…';
  }

  function cancelAi() {
    state.aiRun = (state.aiRun || 0) + 1;
    if (state.aiBusy && window.LocalAI && typeof LocalAI.stop === 'function') {
      try { LocalAI.stop(); } catch (err) { /* ignore */ }
    }
    state.aiBusy = false;
  }

  function startAiPrompt(q) {
    if (!window.LocalAI || typeof LocalAI.run !== 'function') {
      state.aiError = 'Local AI is not available on this page.';
      state.aiMode = 'template';
      state.aiBusy = false;
      paintResult();
      return;
    }
    const spec = buildAiSpec(q, state.result);
    const token = ++state.aiRun;
    state.aiBusy = true;
    state.aiText = '';
    state.aiError = '';
    state.aiMode = 'template';
    paintResult();
    LocalAI.run(spec, {
      onChunk(shown) {
        if (token !== state.aiRun) return;
        const text = cleanAiText(shown);
        if (!text) return;
        state.aiText = text;
        state.aiBusy = true;
        if (state.aiViewPref !== 'template') state.aiMode = 'ai';
        paintResult();
      },
      onDone(finalText) {
        if (token !== state.aiRun) return;
        const out = cleanAiText(finalText || state.aiText);
        state.aiBusy = false;
        if (out) {
          state.aiText = out;
          state.aiError = '';
          if (state.aiViewPref !== 'template') state.aiMode = 'ai';
        } else {
          state.aiError = 'The local model returned no text.';
          state.aiMode = 'template';
        }
        paintResult();
      },
      onError(err) {
        if (token !== state.aiRun) return;
        state.aiBusy = false;
        state.aiError = (err && err.message) || 'The local model could not write the prompt.';
        if (!state.aiText) state.aiMode = 'template';
        paintResult();
      },
      onCancel() {
        if (token !== state.aiRun) return;
        state.aiBusy = false;
        if (!state.aiText) state.aiMode = 'template';
        paintResult();
      },
    });
  }

  function viewHtml() {
    return `
    <div class="page wide pg-page">
      <header class="page-head">
        <div>
          <p class="kicker">Tools · Prompts</p>
          <h1>Prompt Generator</h1>
          <p class="lede">Turn any idea into a detailed, ready-to-use prompt for photos, art, writing, marketing, code, video, music, business, or learning. Local AI writes the prompt in your browser, and you can click any highlighted word in the template view to pick another one.</p>
        </div>
        <div class="page-actions">
          <a class="btn ghost" href="#/writing">${ic('pen')} Writing tools</a>
        </div>
      </header>

      <div class="pg-layout">
        <section class="pg-card pg-builder" aria-label="Prompt settings">
          <div class="pg-field">
            <label class="pg-label" for="pgQuery">What do you want to create?</label>
            <textarea id="pgQuery" class="pg-query" rows="3" maxlength="500" placeholder="e.g. girl standing in rain, launch email for a coffee brand, Python expense tracker…">${esc(state.query)}</textarea>
            <span class="pg-hint">Write a topic, scene, product, or task. Press Enter to generate.</span>
          </div>

          <div class="pg-field">
            <span class="pg-label">Category</span>
            <div class="pg-cats" role="group" aria-label="Prompt category">
              ${CATEGORY_OPTIONS.map((c) => `<button type="button" class="pg-cat ${state.category === c.id ? 'on' : ''}" data-pg-cat="${c.id}" aria-pressed="${state.category === c.id}">${ic(c.icon)}<span>${esc(c.label)}</span></button>`).join('')}
            </div>
          </div>

          <div class="pg-run">
            <button type="button" class="btn primary pg-run-btn" data-pg-run>${ic('sparkle')} Generate prompt</button>
            <span class="pg-hint">Runs fully in your browser with Local AI.</span>
          </div>

          <div class="pg-field">
            <span class="pg-label">Try an example</span>
            <div class="pg-samples">
              ${SAMPLES.map((s, i) => `<button type="button" class="pg-sample" data-pg-sample="${i}">${esc(s.label)}</button>`).join('')}
            </div>
          </div>
        </section>

        <section class="pg-card pg-result" aria-label="Generated prompt">
          <div class="pg-result-head">
            <div class="pg-result-meta" id="pgMeta"></div>
            <div class="pg-result-actions">
              <button type="button" class="btn mini ghost pg-stop" data-pg-stop hidden>${ic('close')} Stop AI</button>
              <button type="button" class="btn mini pg-copy" data-pg-copy>${ic('copy')} <span>Copy prompt</span></button>
            </div>
          </div>
          <div class="pg-output-wrap" id="pgOutputWrap"></div>
          <p class="pg-privacy">${ic('shield')} Your prompt is written in your browser by your local AI model. Nothing is uploaded. If AI is unavailable, an offline template is shown.</p>
        </section>
      </div>
    </div>`;
  }

  function renderSegments(result) {
    return result.segments.map((seg) => {
      if (seg.type === 'text') return esc(seg.text);
      const slot = result.slots[seg.slot];
      if (!slot) return '';
      const open = state.openSlot === slot.index;
      return `<button type="button" class="pg-slot pg-slot-${slot.kind}${open ? ' is-open' : ''}" data-pg-slot="${slot.index}" aria-haspopup="listbox" aria-expanded="${open}" title="${esc(slot.title)}">${esc(slot.value)}<span class="pg-slot-caret" aria-hidden="true">${ic('chevron')}</span></button>`;
    }).join('');
  }

  function paintResult() {
    const result = state.result;
    if (copyBtn) copyBtn.disabled = !activeText();
    if (runBtn) {
      runBtn.disabled = state.aiBusy;
      runBtn.innerHTML = state.aiBusy ? `${ic('sparkle')} Writing prompt…` : `${ic('sparkle')} Generate prompt`;
    }
    if (stopBtn) stopBtn.hidden = !state.aiBusy;
    if (!wrapEl) return;
    if (!result) {
      if (metaEl) metaEl.innerHTML = '';
      wrapEl.innerHTML = '<div class="pg-empty">' + ic('sparkle') + '<b>Your detailed prompt will appear here.</b><span>Write a query on the left, pick a category, and press Generate prompt.</span></div>';
      return;
    }
    const showAi = state.aiMode === 'ai' && !!state.aiText;
    const text = activeText();
    const words = text ? text.split(/\s+/).filter(Boolean).length : 0;
    const catLabel = CATEGORY_LABELS[result.category] || 'Prompt';
    const hasAi = !!state.aiText;
    if (metaEl) {
      metaEl.innerHTML = `<span class="pg-badge">${ic(CATEGORY_ICONS[result.category] || 'sparkle')}${esc(catLabel)}</span>`
        + (result.autoDetected ? '<span class="pg-auto">auto-detected</span>' : '')
        + (showAi ? `<span class="pg-badge pg-badge-ai">${ic('sparkle')}Local AI</span>` : '')
        + `<span class="pg-count">${words} words</span>`
        + (hasAi
          ? `<button type="button" class="pg-view-btn" data-pg-view="${showAi ? 'template' : 'ai'}">${showAi ? 'Template view' : 'Local AI view'}</button>`
          : `<span class="pg-count">${result.slots.length} inline choices</span>`);
    }
    const busyHtml = state.aiBusy
      ? `<div class="pg-ai-status" id="pgAiStatus" role="status"><span class="pg-ai-spinner" aria-hidden="true"></span><span data-pg-ai-status-text>${esc(aiStatusText())}</span></div>`
      : '';
    const errorHtml = (!state.aiBusy && state.aiError)
      ? `<div class="pg-ai-error" role="alert"><span>Local AI could not write the prompt: ${esc(state.aiError)}${hasAi ? '' : ' Showing the template prompt.'}</span><button type="button" class="btn mini" data-pg-retry>Try local AI</button></div>`
      : '';
    if (showAi) {
      wrapEl.innerHTML = busyHtml + errorHtml
        + `<div class="pg-output pg-ai-output${state.aiBusy ? ' is-streaming' : ''}" id="pgOutput">${esc(state.aiText)}</div>`;
      return;
    }
    wrapEl.innerHTML = busyHtml + errorHtml + `
      <div class="pg-legend" aria-hidden="true">
        <span class="pg-legend-item"><span class="pg-swatch pg-swatch-noun"></span>Noun</span>
        <span class="pg-legend-item"><span class="pg-swatch pg-swatch-verb"></span>Verb</span>
        <span class="pg-legend-item"><span class="pg-swatch pg-swatch-spec"></span>Setting</span>
        <span class="pg-legend-tip">Click any highlighted word to choose another.</span>
      </div>
      <p class="pg-output" id="pgOutput">${renderSegments(result)}</p>`;
  }

  function updateCategoryButtons() {
    if (!page) return;
    $$('[data-pg-cat]', page).forEach((btn) => {
      const on = btn.dataset.pgCat === state.category;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function hidePop() {
    if (popEl) { popEl.hidden = true; popEl.innerHTML = ''; popEl.style.left = ''; popEl.style.top = ''; }
  }

  function closePop(focusIdx) {
    if (state.openSlot === null) return;
    state.openSlot = null;
    hidePop();
    paintResult();
    if (typeof focusIdx === 'number' && page) {
      const btn = page.querySelector(`[data-pg-slot="${focusIdx}"]`);
      if (btn) btn.focus({ preventScroll: true });
    }
  }

  function openPop(idx, btn) {
    if (state.openSlot === idx) { closePop(false); return; }
    const slot = state.result && state.result.slots[idx];
    if (!slot) return;
    const rect = btn.getBoundingClientRect();
    state.openSlot = idx;
    paintResult();
    if (!popEl) return;
    const title = slot.kind === 'verb' ? 'Choose a verb' : slot.kind === 'noun' ? 'Choose a noun' : 'Choose a setting';
    popEl.innerHTML = `<div class="pg-pop-head">${esc(title)}</div><div class="pg-pop-list" role="listbox">`
      + slot.options.map((o) => `<button type="button" class="pg-opt${o === slot.value ? ' is-selected' : ''}" role="option" aria-selected="${o === slot.value}" data-pg-opt="${esc(o)}"><span>${esc(o)}</span>${o === slot.value ? ic('check') : ''}</button>`).join('')
      + '</div>';
    popEl.hidden = false;
    const w = popEl.offsetWidth || 230;
    const h = popEl.offsetHeight || 220;
    let left = rect.left;
    if (left + w > window.innerWidth - 12) left = Math.max(12, window.innerWidth - w - 12);
    let top = rect.bottom + 8;
    if (top + h > window.innerHeight - 12) top = Math.max(12, rect.top - h - 8);
    popEl.style.left = Math.round(left) + 'px';
    popEl.style.top = Math.round(top) + 'px';
    const selected = popEl.querySelector('.pg-opt.is-selected') || popEl.querySelector('.pg-opt');
    if (selected) selected.focus({ preventScroll: true });
  }

  function selectOption(value) {
    const idx = state.openSlot;
    if (idx === null || !state.result || !state.result.slots[idx]) return;
    state.result.slots[idx].value = value;
    state.openSlot = null;
    hidePop();
    paintResult();
    if (page) {
      const btn = page.querySelector(`[data-pg-slot="${idx}"]`);
      if (btn) btn.focus({ preventScroll: true });
    }
  }

  function runGenerate(opts) {
    const o = opts || {};
    const q = String(state.query || '').trim();
    if (!q) {
      cancelAi();
      state.result = null;
      state.openSlot = null;
      hidePop();
      paintResult();
      say('Describe what you want to create first.', 'bad');
      return;
    }
    cancelAi();
    state.result = engine.generate(q, state.category);
    state.openSlot = null;
    hidePop();
    state.aiText = '';
    state.aiError = '';
    state.aiMode = 'template';
    state.aiViewPref = 'ai';
    if (o.ai !== false) state.aiEnabled = true;
    paintResult();
    if (o.ai !== false) startAiPrompt(q);
  }

  function copyPrompt() {
    if (!state.result) return;
    const text = activeText();
    if (!text) return;
    const done = () => {
      say('Prompt copied to clipboard.');
      if (!copyBtn) return;
      const label = copyBtn.querySelector('span');
      if (label) {
        label.textContent = 'Copied!';
        clearTimeout(copyTimer);
        copyTimer = setTimeout(() => { if (label.isConnected) label.textContent = 'Copy prompt'; }, 1600);
      }
    };
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, done) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      done();
    } catch (err) {
      say('Could not copy automatically. Select the prompt text and copy it.', 'bad');
    }
  }

  function handles(view) {
    return view === 'promptgen';
  }

  function mount(route, app) {
    if (ac) ac.abort();
    ac = new AbortController();
    const signal = ac.signal;
    app.innerHTML = viewHtml();
    page = $('.pg-page', app);
    queryEl = $('#pgQuery', app);
    wrapEl = $('#pgOutputWrap', app);
    metaEl = $('#pgMeta', app);
    copyBtn = $('[data-pg-copy]', app);
    runBtn = $('[data-pg-run]', app);
    stopBtn = $('[data-pg-stop]', app);
    popEl = document.getElementById('pgPop');
    if (!popEl) {
      popEl = document.createElement('div');
      popEl.id = 'pgPop';
      popEl.className = 'pg-pop';
      popEl.hidden = true;
      document.body.appendChild(popEl);
    } else {
      popEl.className = 'pg-pop';
      popEl.hidden = true;
      popEl.innerHTML = '';
    }
    if (queryEl) queryEl.value = state.query;

    if (page) {
      page.addEventListener('click', (e) => {
        if (e.target.closest('#pgPop')) return;
        const catBtn = e.target.closest('[data-pg-cat]');
        if (catBtn) {
          state.category = catBtn.dataset.pgCat || 'auto';
          updateCategoryButtons();
          if (String(state.query || '').trim()) runGenerate({ ai: state.aiEnabled });
          else { cancelAi(); state.result = null; paintResult(); }
          return;
        }
        const sampleBtn = e.target.closest('[data-pg-sample]');
        if (sampleBtn) {
          const sample = SAMPLES[Number(sampleBtn.dataset.pgSample)];
          if (!sample) return;
          state.query = sample.query;
          state.category = 'auto';
          if (queryEl) queryEl.value = state.query;
          updateCategoryButtons();
          runGenerate();
          return;
        }
        if (e.target.closest('[data-pg-run]')) { runGenerate(); return; }
        if (e.target.closest('[data-pg-copy]')) { copyPrompt(); return; }
        if (e.target.closest('[data-pg-stop]')) { cancelAi(); paintResult(); return; }
        if (e.target.closest('[data-pg-retry]')) {
          const qRetry = String(state.query || '').trim();
          if (qRetry && state.result) startAiPrompt(qRetry);
          return;
        }
        const viewBtn = e.target.closest('[data-pg-view]');
        if (viewBtn) {
          const view = viewBtn.dataset.pgView === 'ai' ? 'ai' : 'template';
          state.aiMode = view;
          state.aiViewPref = view;
          paintResult();
          return;
        }
        const slotBtn = e.target.closest('[data-pg-slot]');
        if (slotBtn) { openPop(Number(slotBtn.dataset.pgSlot), slotBtn); }
      });
    }

    if (queryEl) {
      queryEl.addEventListener('input', () => { state.query = queryEl.value; });
      queryEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); runGenerate(); }
      });
    }

    if (popEl) {
      popEl.addEventListener('click', (e) => {
        const opt = e.target.closest('[data-pg-opt]');
        if (!opt) return;
        selectOption(opt.dataset.pgOpt);
      }, { signal });
      popEl.addEventListener('keydown', (e) => {
        const opts = $$('.pg-opt', popEl);
        if (!opts.length) return;
        const cur = opts.indexOf(document.activeElement);
        if (e.key === 'ArrowDown') { e.preventDefault(); opts[(cur + 1 + opts.length) % opts.length].focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); opts[(cur - 1 + opts.length) % opts.length].focus(); }
        else if (e.key === 'Home') { e.preventDefault(); opts[0].focus(); }
        else if (e.key === 'End') { e.preventDefault(); opts[opts.length - 1].focus(); }
        else if (e.key === 'Escape') { e.preventDefault(); closePop(state.openSlot); }
      }, { signal });
    }

    document.addEventListener('click', (e) => {
      if (state.openSlot === null) return;
      if (e.target.closest('#pgPop') || e.target.closest('[data-pg-slot]')) return;
      closePop(null);
    }, { signal });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.openSlot !== null && !(e.target.closest && e.target.closest('#pgPop'))) {
        closePop(state.openSlot);
      }
    }, { signal });
    window.addEventListener('resize', () => { if (state.openSlot !== null) closePop(null); }, { signal });
    window.addEventListener('scroll', () => { if (state.openSlot !== null) closePop(null); }, { signal, passive: true });
    window.addEventListener('hashchange', () => { state.openSlot = null; hidePop(); }, { signal });

    if (window.LocalAI && typeof LocalAI.subscribe === 'function') {
      if (unsubAi) unsubAi();
      unsubAi = LocalAI.subscribe((snap) => {
        if (!state.aiBusy) return;
        const el = document.getElementById('pgAiStatus');
        const span = el && el.querySelector('[data-pg-ai-status-text]');
        if (span) span.textContent = aiStatusText(snap);
      });
    }
    signal.addEventListener('abort', () => {
      if (unsubAi) { unsubAi(); unsubAi = null; }
      if (state.aiBusy) cancelAi();
    });

    updateCategoryButtons();
    runGenerate({ ai: false });
    window.scrollTo(0, 0);
  }

  return { handles, mount, engine };
})();

if (typeof window !== 'undefined') window.PromptGenUI = PromptGenUI;
