/* =====================================================
   SMS module — semi-automatic SMS without any gateway.

   Nothing is sent by this app. It prepares the message and opens
   the device's own messaging app (sms: link) or WhatsApp (wa.me);
   the admin taps Send there. No API key, no backend, no secrets.

   Split into two parts:
     1. Pure helpers (no DOM, no Firebase) — safe to unit test.
     2. UI controllers for the "Send SMS to tenant" card and the
        "Send SMS / Notice" page. Firestore access is injected by
        app.js through initSms(), so Firebase is set up only once.

   ---------------------------------------------------------------
   Unit-test checklist (run in the browser console or Node):
     normalizeBdPhone('01712345678').e164        === '+8801712345678'
     normalizeBdPhone('8801712345678').e164      === '+8801712345678'
     normalizeBdPhone('+8801712345678').e164     === '+8801712345678'
     normalizeBdPhone('017-1234 5678').ok        === true   (spaces/dashes stripped)
     normalizeBdPhone('01212345678').ok          === false  (operator digit must be 3-9)
     normalizeBdPhone('0171234567').ok           === false  (too short)
     buildSmsLink('01712345678', 'a&b', false)   === 'sms:+8801712345678?body=a%26b'
     buildSmsLink('01712345678', 'a&b', true)    === 'sms:+8801712345678&body=a%26b'
     buildSmsLink('0121', 'x')                   === null   (no link for invalid numbers)
     encodeURIComponent keeps: newline → %0A, '?' → %3F, '#' → %23,
       ':' → %3A, '/' → %2F, '=' → %3D, Bangla → %E0%A6..., so the
       receipt link inside the body survives intact.
     buildWhatsAppLink('01712345678', 'hi')      === 'https://wa.me/8801712345678?text=hi'
     formatMonth('2026-12')                      === 'December 2026' (no timezone shift)
     formatAmount(12000)                         === '12,000'
     buildDueLine(0)                             === ''
     buildDueLine(1500)                          === ' বকেয়া: 1,500 টাকা।'
     analyzeSms('a'.repeat(160)).segments        === 1   (GSM-7)
     analyzeSms('a'.repeat(161)).segments        === 2   (153 per part)
     analyzeSms('ক'.repeat(70)).segments         === 1   (Unicode)
     analyzeSms('ক'.repeat(71)).segments         === 2   (67 per part)
   ===================================================== */

/* ---------- Shared constants ---------- */

/** The one place the public receipt URL is defined (QR code + SMS {link}). */
export const RECEIPT_PAGE_URL = 'https://tenant-record-three.vercel.app/receipt.html';

/** Default value of the "Contact number" setting ({contact}). */
export const DEFAULT_CONTACT = '+8801911336245';

/** Default SMS templates. Keys match settings/config.smsTemplates. */
export const DEFAULT_TEMPLATES = Object.freeze({
    rent:
        'ধন্যবাদ! আপনার {month} এর ভাড়া {paid} টাকা গ্রহণ করা হয়েছে।{dueLine}\n' +
        'ইনভয়েস আইডি: {invoice}\n' +
        'ইনভয়েস দেখতে ও ডাউনলোড করতে ভিজিট করুন: {link}\n' +
        'যেকোনো প্রয়োজনে যোগাযোগ করুন: {contact}',
    advance:
        'ধন্যবাদ! আপনার অগ্রিম/জামানত বাবদ {paid} টাকা গ্রহণ করা হয়েছে।{dueLine}\n' +
        'ইনভয়েস আইডি: {invoice}\n' +
        'ইনভয়েস দেখতে ও ডাউনলোড করতে ভিজিট করুন: {link}\n' +
        'যেকোনো প্রয়োজনে যোগাযোগ করুন: {contact}',
    payDue:
        'ধন্যবাদ! আপনার বকেয়া বাবদ {paid} টাকা গ্রহণ করা হয়েছে।{dueLine}\n' +
        'ইনভয়েস আইডি: {invoice}\n' +
        'ইনভয়েস দেখতে ও ডাউনলোড করতে ভিজিট করুন: {link}\n' +
        'যেকোনো প্রয়োজনে যোগাযোগ করুন: {contact}',
    reminder:
        'আপনার {month} এর ভাড়ার {due} টাকা বকেয়া আছে। অনুগ্রহ করে দ্রুত পরিশোধ করুন।\n' +
        'যেকোনো প্রয়োজনে যোগাযোগ করুন: {contact}'
});

/** Template kind → sms_logs.type */
export const SMS_LOG_TYPE = Object.freeze({
    rent: 'payment', advance: 'advance', payDue: 'due', reminder: 'reminder'
});

/** Label used for {month} when a due belongs to an advance/security deposit. */
export const ADVANCE_MONTH_LABEL = 'অগ্রিম/জামানত';

/** Quick templates on the Send SMS / Notice page. */
export const NOTICE_TEMPLATES = Object.freeze({
    notice:
        'প্রিয় {name}, {property} কর্তৃপক্ষের পক্ষ থেকে জানানো যাচ্ছে যে, [এখানে নোটিশ লিখুন]।\n' +
        'যেকোনো প্রয়োজনে যোগাযোগ করুন: {contact}',
    maintenance:
        'প্রিয় {name}, রক্ষণাবেক্ষণের কাজের জন্য [তারিখ] [সময়] পর্যন্ত [পানি/বিদ্যুৎ/লিফট] বন্ধ থাকবে। সাময়িক অসুবিধার জন্য আমরা দুঃখিত।\n' +
        '- {property}',
    rentReminder:
        'প্রিয় {name}, অনুগ্রহ করে এই মাসের ভাড়া 10 তারিখের মধ্যে পরিশোধ করুন। ধন্যবাদ।\n' +
        'যেকোনো প্রয়োজনে যোগাযোগ করুন: {contact}',
    custom: ''
});

const BD_LOCAL_RE = /^01[3-9]\d{8}$/;

/* GSM 03.38 alphabet: basic set (1 septet) and extension set (2 septets). */
const GSM_BASIC = new Set(Array.from(
    '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?' +
    '¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà'
));
const GSM_EXT = new Set(Array.from('^{}\\[~]|€\f'));

/* =====================================================
   1. Pure helpers
   ===================================================== */

/** Receipt verification URL for one invoice. Used by the QR code and {link}. */
export function receiptUrl(invoiceId) {
    return `${RECEIPT_PAGE_URL}?inv=${encodeURIComponent(invoiceId)}`;
}

/**
 * Normalise a Bangladeshi mobile number.
 * Accepts 01XXXXXXXXX, 8801XXXXXXXXX or +8801XXXXXXXXX (spaces, dashes,
 * dots and brackets are ignored).
 * @returns {{ok:true, input:string, local:string, e164:string} | {ok:false, input:string, error:string}}
 */
export function normalizeBdPhone(input) {
    const raw = String(input ?? '').trim();
    if (!raw) return { ok: false, input: raw, error: 'No phone number saved' };
    const compact = raw.replace(/[\s\-().]/g, '');
    let local = null;
    if (/^\+8801\d{9}$/.test(compact)) local = compact.slice(3);
    else if (/^8801\d{9}$/.test(compact)) local = compact.slice(2);
    else if (/^01\d{9}$/.test(compact)) local = compact;
    if (!local || !BD_LOCAL_RE.test(local)) {
        return { ok: false, input: raw, error: `"${raw}" is not a valid Bangladeshi mobile number (use 01XXXXXXXXX)` };
    }
    return { ok: true, input: raw, local, e164: '+88' + local };
}

/** True on iPhone / iPad / iPod (including iPadOS that reports as a Mac). */
export function isIOS(nav = globalThis.navigator) {
    if (!nav) return false;
    const ua = nav.userAgent || '';
    return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1);
}

/**
 * Build an sms: link. Android uses "?body=", iOS uses "&body=".
 * The body is always passed through encodeURIComponent.
 * @returns {string|null} null when the number is invalid.
 */
export function buildSmsLink(phone, body, ios = isIOS()) {
    const p = normalizeBdPhone(phone);
    if (!p.ok) return null;
    return `sms:${p.e164}${ios ? '&' : '?'}body=${encodeURIComponent(String(body ?? ''))}`;
}

/** Build a WhatsApp click-to-chat link (wa.me wants digits only, no "+"). */
export function buildWhatsAppLink(phone, body) {
    const p = normalizeBdPhone(phone);
    if (!p.ok) return null;
    return `https://wa.me/${p.e164.slice(1)}?text=${encodeURIComponent(String(body ?? ''))}`;
}

/** 12000 → "12,000" (English digits, no currency sign). */
export function formatAmount(n) {
    const num = Number(n);
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(Number.isFinite(num) ? num : 0);
}

/** "2026-12" → "December 2026". Built in UTC so the month never shifts. */
export function formatMonth(ym) {
    const m = /^(\d{4})-(\d{2})$/.exec(String(ym ?? ''));
    if (!m) return String(ym ?? '');
    const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1));
    return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
}

/** {dueLine}: " বকেয়া: 1,500 টাকা।" when something is still due, otherwise "". */
export function buildDueLine(due) {
    return Number(due) > 0 ? ` বকেয়া: ${formatAmount(due)} টাকা।` : '';
}

/**
 * Replace {placeholders} in one pass. Unknown placeholders are left as typed,
 * so a typo stays visible in the editable preview instead of disappearing.
 */
export function renderTemplate(template, vars) {
    return String(template ?? '').replace(/\{(\w+)\}/g, (match, key) =>
        Object.prototype.hasOwnProperty.call(vars, key) && vars[key] != null ? String(vars[key]) : match);
}

/** Clean up a message after {name} was left blank ("প্রিয় , ..." → "প্রিয়, ..."). */
export function tidyBlankName(text) {
    return String(text).replace(/ {2,}/g, ' ').replace(/ +([,।.!?])/g, '$1');
}

/**
 * Compose a payment / due / reminder SMS from the saved (or default) template.
 * @param {'rent'|'advance'|'payDue'|'reminder'} kind
 * @param {{rentMonth?:string, month?:string, paid?:number, due?:number, invoice?:string, name?:string}} data
 *        `month` (already formatted) wins over `rentMonth` (YYYY-MM).
 * @param {{propertyName?:string, contactNumber?:string, templates?:object}} settings
 */
export function composeSmsMessage(kind, data, settings = {}) {
    const template = (settings.templates && settings.templates[kind]) || DEFAULT_TEMPLATES[kind] || '';
    const due = Number(data.due) || 0;
    return renderTemplate(template, {
        month: data.month != null ? data.month : formatMonth(data.rentMonth),
        paid: formatAmount(data.paid),
        due: formatAmount(due),
        dueLine: buildDueLine(due),
        invoice: data.invoice || '',
        link: data.invoice ? receiptUrl(data.invoice) : '',
        contact: settings.contactNumber || DEFAULT_CONTACT,
        name: data.name || '',
        property: settings.propertyName || ''
    });
}

/**
 * Character / segment count.
 * GSM-7: 160 per SMS, 153 per part when split.
 * Unicode (Bangla): 70 per SMS, 67 per part when split.
 */
export function analyzeSms(text) {
    const s = String(text ?? '');
    let septets = 0, gsm = true;
    for (const ch of s) {
        if (GSM_BASIC.has(ch)) septets += 1;
        else if (GSM_EXT.has(ch)) septets += 2;
        else { gsm = false; break; }
    }
    const [length, single, multi, encoding] = gsm
        ? [septets, 160, 153, 'GSM-7']
        : [s.length, 70, 67, 'Unicode']; // s.length = UTF-16 units, which is what UCS-2 SMS counts
    const segments = length === 0 ? 0 : length <= single ? 1 : Math.ceil(length / multi);
    return { encoding, length, segments, perSegment: segments > 1 ? multi : single };
}

/** Split "01711..., +8801911...\n8801811..." into normalised, de-duplicated entries. */
export function parseNumberList(text) {
    const seen = new Set();
    const out = [];
    String(text ?? '').split(/[,;\n]+/).map(s => s.trim()).filter(Boolean).forEach(item => {
        const p = normalizeBdPhone(item);
        const key = p.ok ? p.e164 : 'bad:' + item;
        if (seen.has(key)) return;
        seen.add(key);
        out.push(p);
    });
    return out;
}

/* =====================================================
   2. UI controllers
   ===================================================== */

let deps = {
    isGuest: () => false,
    logSms: async () => {},            // (entry) => Promise
    getTenants: async () => [],        // () => Promise<[{id,name,phone,status}]>
    getSmsLogs: async () => [],        // () => Promise<[{...log, date:Date}]>
    getSettings: () => ({}),           // () => {propertyName, contactNumber, templates}
    toast: (msg, type) => (window.UI ? window.UI.toast(msg, type) : console.log(msg))
};

const byId = (id) => document.getElementById(id);

/** Connect the module to app.js and bind all SMS UI once. */
export function initSms(options) {
    deps = { ...deps, ...options };
    bindComposer();
    bindNoticePage();
}

/** Copy text to the clipboard, with a fallback for older mobile browsers. */
export async function copyText(text) {
    try {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
            return true;
        }
    } catch (e) { /* fall through */ }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
}

/** Point an <a> at href, or disable it when href is null. */
function setLink(a, href) {
    if (!a) return;
    if (href) {
        a.href = href;
        a.removeAttribute('aria-disabled');
        a.classList.remove('is-disabled');
    } else {
        a.removeAttribute('href');
        a.setAttribute('aria-disabled', 'true');
        a.classList.add('is-disabled');
    }
}

/** Fill a counter element with "123 chars · Unicode · 2 SMS (67/part)". */
function renderCounter(el, text) {
    if (!el) return;
    const a = analyzeSms(text);
    if (a.segments === 0) {
        el.textContent = 'Empty message';
        el.classList.remove('warn');
        return;
    }
    const parts = a.segments === 1 ? '1 SMS' : `${a.segments} SMS parts`;
    let line = `${a.length} chars · ${a.encoding} · ${parts} (${a.perSegment} per ${a.segments === 1 ? 'SMS' : 'part'})`;
    if (a.segments > 1) line += ' — long message, it will be sent as several SMS';
    el.textContent = line;
    el.classList.toggle('warn', a.segments > 1);
}

/** Write an "opened" log entry; never blocks the click. */
function logOpened(entry) {
    if (deps.isGuest()) return;
    Promise.resolve(deps.logSms(entry))
        .then(() => scheduleHistoryRefresh())
        .catch(err => {
            console.warn('sms_logs write failed', err);
            deps.toast('SMS app opened, but the log entry could not be saved.', 'warning');
        });
}

/* ---------- "Send SMS to tenant" card ---------- */

const composer = { ctx: null, phone: null, lastFocus: null };

function bindComposer() {
    const modal = byId('sms-modal');
    if (!modal || modal.dataset.bound) return;
    modal.dataset.bound = '1';

    byId('sms-message').addEventListener('input', updateComposer);

    const guard = (e, channel) => {
        const a = e.currentTarget;
        if (a.classList.contains('is-disabled')) {
            e.preventDefault();
            deps.toast(composerBlockReason(), 'warning');
            return;
        }
        logOpened({
            tenantId: composer.ctx.tenantId || null,
            tenantName: composer.ctx.tenantName || '',
            phone: composer.phone.e164,
            message: byId('sms-message').value,
            type: composer.ctx.type,
            channel
        });
        modal.classList.add('is-opened');
        byId('sms-skip').textContent = 'Done';
    };
    byId('sms-open').addEventListener('click', (e) => guard(e, 'sms'));
    byId('sms-whatsapp').addEventListener('click', (e) => guard(e, 'whatsapp'));

    byId('sms-copy').addEventListener('click', async () => {
        const ok = await copyText(byId('sms-message').value);
        deps.toast(ok ? 'Message copied' : 'Copy failed. Select the text and copy it manually.', ok ? 'success' : 'error');
    });
    byId('sms-skip').addEventListener('click', closeSmsComposer);
    byId('close-sms-modal').addEventListener('click', closeSmsComposer);
}

function composerBlockReason() {
    if (deps.isGuest()) return 'Guest mode: sending SMS is disabled.';
    if (!composer.phone || !composer.phone.ok) return 'This tenant has no valid phone number.';
    return 'The message is empty.';
}

function updateComposer() {
    const msg = byId('sms-message').value;
    const blocked = deps.isGuest() || !composer.phone || !composer.phone.ok || !msg.trim();
    setLink(byId('sms-open'), blocked ? null : buildSmsLink(composer.phone.e164, msg));
    setLink(byId('sms-whatsapp'), blocked ? null : buildWhatsAppLink(composer.phone.e164, msg));
    renderCounter(byId('sms-counter'), msg);
}

/**
 * Show the SMS card. Never opens the SMS app by itself — the admin's own
 * click on "Open SMS app" does, which browsers allow.
 * @param {{tenantId?:string, tenantName:string, phone:string, message:string, type:string, subtitle?:string}} ctx
 */
export function openSmsComposer(ctx) {
    const modal = byId('sms-modal');
    if (!modal) return;
    composer.ctx = ctx;
    composer.phone = normalizeBdPhone(ctx.phone);
    composer.lastFocus = document.activeElement;

    byId('sms-tenant-name').textContent = ctx.tenantName || '—';
    byId('sms-phone').textContent = composer.phone.ok ? composer.phone.e164 : (ctx.phone || 'No number saved');
    byId('sms-modal-sub').textContent = ctx.subtitle || '';

    const err = byId('sms-phone-error');
    err.textContent = composer.phone.ok ? '' :
        `${composer.phone.error}. Fix it under Tenant list → Edit. You can still copy the message.`;
    err.classList.toggle('hidden', composer.phone.ok);
    byId('sms-guest-note').classList.toggle('hidden', !deps.isGuest());

    byId('sms-message').value = ctx.message || '';
    byId('sms-skip').textContent = 'Skip';
    modal.classList.remove('is-opened');
    updateComposer();
    modal.classList.remove('hidden');

    const first = byId('sms-open').classList.contains('is-disabled') ? byId('sms-copy') : byId('sms-open');
    setTimeout(() => first.focus(), 30);
}

export function closeSmsComposer() {
    const modal = byId('sms-modal');
    if (modal) modal.classList.add('hidden');
    if (composer.lastFocus && document.contains(composer.lastFocus)) composer.lastFocus.focus();
}

/* ---------- "Send SMS / Notice" page ---------- */

const notice = { tenants: [], queue: [], historyTimer: null };

function noticeMode() {
    const checked = document.querySelector('input[name="notice-mode"]:checked');
    return checked ? checked.value : 'one';
}

function bindNoticePage() {
    const sec = byId('sec-send-sms');
    if (!sec || sec.dataset.bound) return;
    sec.dataset.bound = '1';

    document.querySelectorAll('input[name="notice-mode"]').forEach(r =>
        r.addEventListener('change', () => { showModeGroup(); updateNoticeCounter(); }));

    sec.querySelectorAll('[data-notice-template]').forEach(btn => btn.addEventListener('click', () => {
        const key = btn.dataset.noticeTemplate;
        const box = byId('notice-message');
        box.value = NOTICE_TEMPLATES[key] || '';
        sec.querySelectorAll('[data-notice-template]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
        box.focus();
        onNoticeMessageInput();
    }));

    byId('notice-message').addEventListener('input', onNoticeMessageInput);
    byId('notice-tenant-select').addEventListener('change', updateNoticeCounter);
    byId('notice-tenant-list').addEventListener('change', () => { updateSelectedCount(); updateNoticeCounter(); });
    byId('notice-custom-numbers').addEventListener('input', validateCustomNumbers);

    byId('notice-select-all').addEventListener('click', () => setChecks(() => true));
    byId('notice-select-active').addEventListener('click', () => setChecks(t => t.status !== 'inactive'));
    byId('notice-select-none').addEventListener('click', () => setChecks(() => false));

    byId('notice-build-queue').addEventListener('click', buildQueue);
    byId('notice-queue').addEventListener('click', onQueueClick);
    byId('notice-next').addEventListener('click', sendNext);
    byId('notice-copy-numbers').addEventListener('click', async () => {
        const nums = notice.queue.filter(r => r.phone.ok).map(r => r.phone.e164);
        if (!nums.length) { deps.toast('No valid numbers in the queue.', 'warning'); return; }
        const ok = await copyText(nums.join(', '));
        deps.toast(ok ? `${nums.length} number${nums.length > 1 ? 's' : ''} copied` : 'Copy failed.', ok ? 'success' : 'error');
    });
    byId('notice-copy-message').addEventListener('click', async () => {
        const text = messageFor({ name: '' });
        if (!text.trim()) { deps.toast('Write a message first.', 'warning'); return; }
        const ok = await copyText(text);
        deps.toast(ok ? 'Message copied' : 'Copy failed.', ok ? 'success' : 'error');
    });
    byId('sms-history-refresh').addEventListener('click', renderHistory);
}

/** Called by app.js every time the page is opened. */
export async function refreshNoticePage() {
    if (!byId('sec-send-sms')) return;
    const guest = deps.isGuest();
    byId('notice-guest-banner').classList.toggle('hidden', !guest);
    byId('notice-build-queue').textContent = 'Prepare send queue';

    try {
        notice.tenants = await deps.getTenants();
    } catch (e) {
        notice.tenants = [];
        deps.toast('Could not load tenants for SMS.', 'error');
    }
    renderTenantPickers();
    showModeGroup();
    updateNoticeCounter();
    renderQueue();
    renderHistory();
}

function showModeGroup() {
    const mode = noticeMode();
    ['one', 'multi', 'custom'].forEach(m => byId('notice-group-' + m).classList.toggle('hidden', m !== mode));
}

function renderTenantPickers() {
    const select = byId('notice-tenant-select');
    const list = byId('notice-tenant-list');
    select.innerHTML = '';
    list.innerHTML = '';

    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = notice.tenants.length ? '-- Select tenant --' : 'No tenants found';
    select.appendChild(placeholder);

    notice.tenants.forEach(t => {
        const p = normalizeBdPhone(t.phone);
        const inactive = t.status === 'inactive';

        const opt = document.createElement('option');
        opt.value = t.id;
        opt.textContent = `${t.name} — ${p.ok ? p.local : 'invalid number'}${inactive ? ' (inactive)' : ''}`;
        select.appendChild(opt);

        const label = document.createElement('label');
        label.className = 'check-row' + (inactive ? ' is-inactive' : '');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.value = t.id;
        const name = document.createElement('span');
        name.className = 'check-name';
        name.textContent = t.name;
        const meta = document.createElement('small');
        meta.className = p.ok ? 'check-meta' : 'check-meta bad';
        meta.textContent = (p.ok ? p.local : 'invalid number') + (inactive ? ' · inactive' : '');
        label.append(box, name, meta);
        list.appendChild(label);
    });
    updateSelectedCount();
}

function setChecks(predicate) {
    const map = new Map(notice.tenants.map(t => [t.id, t]));
    byId('notice-tenant-list').querySelectorAll('input[type="checkbox"]').forEach(box => {
        box.checked = predicate(map.get(box.value) || {});
    });
    updateSelectedCount();
    updateNoticeCounter();
}

function updateSelectedCount() {
    const n = byId('notice-tenant-list').querySelectorAll('input:checked').length;
    byId('notice-selected-count').textContent = `${n} selected`;
}

function validateCustomNumbers() {
    const bad = parseNumberList(byId('notice-custom-numbers').value).filter(p => !p.ok);
    const el = byId('notice-custom-errors');
    el.textContent = bad.length ? 'Invalid: ' + bad.map(p => p.input).join(', ') : '';
    el.classList.toggle('hidden', !bad.length);
}

/** Recipients for the current mode: [{key, tenantId, name, phone}] */
function collectRecipients() {
    const mode = noticeMode();
    const byIdMap = new Map(notice.tenants.map(t => [t.id, t]));
    const fromTenant = (t) => ({ key: 't:' + t.id, tenantId: t.id, name: t.name, phone: normalizeBdPhone(t.phone) });

    if (mode === 'one') {
        const t = byIdMap.get(byId('notice-tenant-select').value);
        return t ? [fromTenant(t)] : [];
    }
    if (mode === 'multi') {
        return Array.from(byId('notice-tenant-list').querySelectorAll('input:checked'))
            .map(box => byIdMap.get(box.value)).filter(Boolean).map(fromTenant);
    }
    // custom numbers: match against tenants so {name} still works when possible
    const tenantByPhone = new Map();
    notice.tenants.forEach(t => { const p = normalizeBdPhone(t.phone); if (p.ok) tenantByPhone.set(p.e164, t); });
    return parseNumberList(byId('notice-custom-numbers').value).map((p, i) => {
        const t = p.ok ? tenantByPhone.get(p.e164) : null;
        return { key: 'c:' + (p.ok ? p.e164 : i + ':' + p.input), tenantId: t ? t.id : null, name: t ? t.name : '', phone: p };
    });
}

/** The message for one recipient, with {name}, {property} and {contact} filled in. */
function messageFor(recipient) {
    const s = deps.getSettings() || {};
    const out = renderTemplate(byId('notice-message').value, {
        name: recipient.name || '',
        property: s.propertyName || '',
        contact: s.contactNumber || DEFAULT_CONTACT
    });
    return recipient.name ? out : tidyBlankName(out);
}

function updateNoticeCounter() {
    // Count the longest personalised version, since names change the length.
    const recipients = collectRecipients();
    const longest = recipients.reduce((a, r) => (r.name.length > a.length ? r.name : a), '');
    renderCounter(byId('notice-counter'), messageFor({ name: longest }));
}

function onNoticeMessageInput() {
    updateNoticeCounter();
    if (notice.queue.length) renderQueue(); // keep links in step with the edited text
}

function buildQueue() {
    const recipients = collectRecipients();
    if (!recipients.length) {
        deps.toast(noticeMode() === 'custom' ? 'Type at least one number.' : 'Select at least one tenant.', 'warning');
        return;
    }
    if (!byId('notice-message').value.trim()) {
        deps.toast('Write a message first.', 'warning');
        return;
    }
    const opened = new Set(notice.queue.filter(r => r.status === 'opened').map(r => r.key));
    notice.queue = recipients.map(r => ({ ...r, status: !r.phone.ok ? 'invalid' : opened.has(r.key) ? 'opened' : 'ready' }));
    renderQueue();
    byId('notice-build-queue').textContent = 'Update send queue';
    byId('notice-queue-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

const STATUS_LABEL = { ready: 'Ready', opened: 'Opened', invalid: 'Invalid' };

function renderQueue() {
    const panel = byId('notice-queue-panel');
    const list = byId('notice-queue');
    panel.classList.toggle('hidden', !notice.queue.length);
    list.innerHTML = '';
    const guest = deps.isGuest();

    notice.queue.forEach((r, i) => {
        const li = document.createElement('li');
        li.className = 'q-row is-' + r.status;
        li.dataset.index = String(i);

        const idx = document.createElement('span');
        idx.className = 'q-idx';
        idx.textContent = String(i + 1);

        const who = document.createElement('div');
        who.className = 'q-who';
        const name = document.createElement('strong');
        name.textContent = r.name || 'Custom number';
        const num = document.createElement('small');
        num.className = r.phone.ok ? 'q-num' : 'q-num bad';
        num.textContent = r.phone.ok ? r.phone.e164 : r.phone.error;
        who.append(name, num);

        const status = document.createElement('span');
        status.className = 'q-status';
        status.textContent = STATUS_LABEL[r.status];

        const send = document.createElement('a');
        send.className = 'btn-sms-send';
        send.textContent = r.status === 'opened' ? 'Send again' : 'Send';
        send.dataset.index = String(i);
        setLink(send, (!r.phone.ok || guest) ? null : buildSmsLink(r.phone.e164, messageFor(r)));
        send.setAttribute('aria-label', `Send SMS to ${r.name || r.phone.input}`);

        li.append(idx, who, status, send);
        list.appendChild(li);
    });
    updateQueueProgress();
}

function updateQueueProgress() {
    const valid = notice.queue.filter(r => r.phone.ok);
    const opened = valid.filter(r => r.status === 'opened').length;
    const invalid = notice.queue.length - valid.length;
    byId('notice-progress').textContent =
        `${opened} of ${valid.length} opened` + (invalid ? ` · ${invalid} invalid, skipped` : '');
    const done = valid.length > 0 && opened === valid.length;
    byId('notice-next').disabled = deps.isGuest() || !valid.length || done;
    byId('notice-next').textContent = done ? 'All opened' : 'Next';
    markNextRow();
}

function markNextRow() {
    const nextIndex = notice.queue.findIndex(r => r.status === 'ready');
    byId('notice-queue').querySelectorAll('.q-row').forEach(li =>
        li.classList.toggle('is-next', Number(li.dataset.index) === nextIndex));
}

/** Mark one queue row as opened (in place, so the clicked link is not replaced). */
function markOpened(i) {
    const r = notice.queue[i];
    r.status = 'opened';
    const li = byId('notice-queue').querySelector(`.q-row[data-index="${i}"]`);
    if (li) {
        li.className = 'q-row is-opened';
        li.querySelector('.q-status').textContent = STATUS_LABEL.opened;
        li.querySelector('.btn-sms-send').textContent = 'Send again';
    }
    logOpened({
        tenantId: r.tenantId,
        tenantName: r.name,
        phone: r.phone.e164,
        message: messageFor(r),
        type: r.tenantId ? 'announcement' : 'custom',
        channel: 'sms'
    });
    updateQueueProgress();
}

function onQueueClick(e) {
    const a = e.target.closest('.btn-sms-send');
    if (!a) return;
    if (a.classList.contains('is-disabled')) {
        e.preventDefault();
        deps.toast(deps.isGuest() ? 'Guest mode: sending SMS is disabled.' : 'This number is invalid.', 'warning');
        return;
    }
    markOpened(Number(a.dataset.index));
}

/** "Next": open the SMS app for the next pending recipient (a direct click, so it is allowed). */
function sendNext() {
    if (deps.isGuest()) { deps.toast('Guest mode: sending SMS is disabled.', 'warning'); return; }
    const i = notice.queue.findIndex(r => r.status === 'ready');
    if (i === -1) { deps.toast('Everyone in the queue has been opened.', 'info'); return; }
    const r = notice.queue[i];
    const href = buildSmsLink(r.phone.e164, messageFor(r));
    markOpened(i);
    const li = byId('notice-queue').querySelector(`.q-row[data-index="${i}"]`);
    if (li) li.scrollIntoView({ block: 'nearest' });
    window.location.href = href;
}

/* ---------- SMS history ---------- */

const TYPE_LABEL = {
    payment: 'Rent', advance: 'Advance', due: 'Due paid', reminder: 'Reminder',
    announcement: 'Notice', custom: 'Custom'
};

function scheduleHistoryRefresh() {
    const sec = byId('sec-send-sms');
    if (!sec || sec.classList.contains('hidden')) return;
    clearTimeout(notice.historyTimer);
    notice.historyTimer = setTimeout(renderHistory, 800);
}

async function renderHistory() {
    const list = byId('sms-history-list');
    if (!list) return;
    list.innerHTML = '<li class="history-empty">Loading…</li>';
    let logs = [];
    try {
        logs = await deps.getSmsLogs();
    } catch (e) {
        console.warn('sms_logs read failed', e);
        list.innerHTML = '<li class="history-empty">Could not load SMS history. Check the Firestore rules for sms_logs.</li>';
        return;
    }
    list.innerHTML = '';
    if (!logs.length) {
        list.innerHTML = '<li class="history-empty">No SMS opened yet.</li>';
        return;
    }
    logs.forEach(log => {
        const li = document.createElement('li');
        li.className = 'history-item';

        const top = document.createElement('div');
        top.className = 'history-top';
        const badge = document.createElement('span');
        badge.className = 'type-badge type-' + (log.type || 'custom');
        badge.textContent = TYPE_LABEL[log.type] || log.type || 'SMS';
        const who = document.createElement('strong');
        who.textContent = log.tenantName || 'Custom number';
        const num = document.createElement('small');
        num.className = 'history-num';
        num.textContent = log.phone || '';
        const when = document.createElement('time');
        when.className = 'history-time';
        if (log.date) {
            when.dateTime = log.date.toISOString();
            when.textContent = log.date.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
        }
        top.append(badge, who, num, when);

        const msg = document.createElement('p');
        msg.className = 'history-msg';
        msg.textContent = log.message || '';

        const foot = document.createElement('small');
        foot.className = 'history-foot';
        foot.textContent = log.channel === 'whatsapp' ? 'Opened in WhatsApp' : 'Opened in SMS app';

        li.append(top, msg, foot);
        list.appendChild(li);
    });
}
