import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getFirestore, collection, addDoc, getDocs, query, where, doc, updateDoc, getDoc, setDoc, orderBy, limit, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";
import { getAuth, signInWithEmailAndPassword, signInAnonymously, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { receiptUrl, DEFAULT_CONTACT, DEFAULT_TEMPLATES, SMS_LOG_TYPE, ADVANCE_MONTH_LABEL, initSms, openSmsComposer, refreshNoticePage, composeSmsMessage, formatMonth } from "./sms.js";

const firebaseConfig = {
  apiKey: "AIzaSyAih5VqemWBx7hrY3DKmqrHnP4zEcMs1pY", 
  authDomain: "tenant-5d21f.firebaseapp.com",
  projectId: "tenant-5d21f",
  storageBucket: "tenant-5d21f.firebasestorage.app",
  messagingSenderId: "421609725285",
  appId: "1:421609725285:web:c799ca3eb9ec02dc1a958c"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app); 

let globalPropertyName = "PROPERTY NAME";
let globalContactNumber = DEFAULT_CONTACT;
let globalSmsTemplates = { ...DEFAULT_TEMPLATES };
let isGuestMode = false;

// Tenants already read from Firestore, by id (used for SMS phone lookups)
const tenantCache = new Map();
// Records shown in the open payment-history modal, by record id
let historyRecordMap = new Map();
// Outstanding dues per tenant id: { total, rentDue, rentMonths: [], advanceDue }
let dueSummary = new Map();

const loginScreen = document.getElementById('login-screen');
const loginForm = document.getElementById('login-form');
const btnGuestLogin = document.getElementById('btn-guest-login');
const loginError = document.getElementById('login-error');
const btnLogout = document.getElementById('btn-logout');
const mainContent = document.querySelector('.main-content');
const sidebar = document.querySelector('.sidebar');

const linkDashboard = document.getElementById('link-dashboard');
const linkAddTenant = document.getElementById('link-add-tenant');
const linkTenantList = document.getElementById('link-tenant-list');
const linkCollectRent = document.getElementById('link-collect-rent');
const linkCollectAdvance = document.getElementById('link-collect-advance'); 
const linkSettings = document.getElementById('link-settings');
const linkSendSms = document.getElementById('link-send-sms');

const secDashboard = document.getElementById('sec-dashboard');
const secAddTenant = document.getElementById('sec-add-tenant');
const secTenantList = document.getElementById('sec-tenant-list');
const secCollectRent = document.getElementById('sec-collect-rent');
const secCollectAdvance = document.getElementById('sec-collect-advance'); 
const secSettings = document.getElementById('sec-settings');
const secSendSms = document.getElementById('sec-send-sms');

const tenantForm = document.getElementById('tenant-form');
const rentForm = document.getElementById('rent-form');
const advanceForm = document.getElementById('advance-form'); 
const settingsForm = document.getElementById('settings-form'); 
const dueForm = document.getElementById('due-form');
const tenantTableBody = document.getElementById('tenant-table-body');
const selectTenant = document.getElementById('select-tenant');
const selectAdvanceTenant = document.getElementById('select-advance-tenant'); 
const searchTenant = document.getElementById('search-tenant');

const historyModal = document.getElementById('history-modal');
const closeModal = document.getElementById('close-modal');
const historyTableBody = document.getElementById('history-table-body');
const modalTenantName = document.getElementById('modal-tenant-name');

const editModal = document.getElementById('edit-modal');
const closeEditModal = document.getElementById('close-edit-modal');
const editTenantForm = document.getElementById('edit-tenant-form');

const dueModal = document.getElementById('due-modal');
const closeDueModal = document.getElementById('close-due-modal');

mainContent.style.display = 'none';
sidebar.style.display = 'none';

onAuthStateChanged(auth, (user) => {
    if (user) {
        isGuestMode = user.isAnonymous; 
        loginScreen.classList.add('hidden-login');
        mainContent.style.display = 'block';
        sidebar.style.display = '';
        if (window.UI) window.UI.setMode(isGuestMode);
        if(isGuestMode) alert("Logged in as GUEST. Displaying dummy data. Saving or updating is disabled.");
        loadSettings(); 
        loadTenants(); 
        Router.start();
    } else {
        loginScreen.classList.remove('hidden-login');
        mainContent.style.display = 'none';
        sidebar.style.display = 'none';
        Router.stop();
    }
});

if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const submitBtn = loginForm.querySelector('button[type="submit"]');
        loginError.style.display = 'none';
        submitBtn.innerText = "Logging in...";
        const email = document.getElementById('login-email').value;
        const password = document.getElementById('login-password').value;
        try {
            await signInWithEmailAndPassword(auth, email, password);
            loginError.style.display = 'none';
            loginForm.reset();
        } catch (error) {
            loginError.style.display = 'block';
        } finally { submitBtn.innerText = "Login to Dashboard"; }
    });
}

if (btnGuestLogin) {
    btnGuestLogin.addEventListener('click', async () => {
        btnGuestLogin.innerText = "Entering...";
        try {
            await signInAnonymously(auth);
        } catch (error) {
            alert("Guest login failed. Please check internet connection.");
        } finally { btnGuestLogin.innerText = "Explore as Guest"; }
    });
}

if (btnLogout) {
    btnLogout.addEventListener('click', async (e) => {
        e.preventDefault();
        try { await signOut(auth); } catch (error) {}
    });
}

function hideAllSections() {
    secDashboard.classList.remove('active'); secDashboard.classList.add('hidden');
    secAddTenant.classList.remove('active'); secAddTenant.classList.add('hidden');
    secTenantList.classList.remove('active'); secTenantList.classList.add('hidden');
    secCollectRent.classList.remove('active'); secCollectRent.classList.add('hidden');
    if(secCollectAdvance) { secCollectAdvance.classList.remove('active'); secCollectAdvance.classList.add('hidden'); }
    if(secSettings) { secSettings.classList.remove('active'); secSettings.classList.add('hidden'); }
    if(secSendSms) { secSendSms.classList.remove('active'); secSendSms.classList.add('hidden'); }
}

linkDashboard.addEventListener('click', () => { hideAllSections(); secDashboard.classList.remove('hidden'); secDashboard.classList.add('active'); loadTenants(); });
linkAddTenant.addEventListener('click', () => { hideAllSections(); secAddTenant.classList.remove('hidden'); secAddTenant.classList.add('active'); });
linkTenantList.addEventListener('click', () => { hideAllSections(); secTenantList.classList.remove('hidden'); secTenantList.classList.add('active'); loadTenants(); });
linkCollectRent.addEventListener('click', () => { hideAllSections(); secCollectRent.classList.remove('hidden'); secCollectRent.classList.add('active'); populateTenantDropdowns(); });
if(linkCollectAdvance) {
    linkCollectAdvance.addEventListener('click', () => { hideAllSections(); secCollectAdvance.classList.remove('hidden'); secCollectAdvance.classList.add('active'); populateTenantDropdowns(); });
}
if(linkSettings) {
    linkSettings.addEventListener('click', () => { hideAllSections(); secSettings.classList.remove('hidden'); secSettings.classList.add('active'); });
}
if(linkSendSms) {
    linkSendSms.addEventListener('click', () => { hideAllSections(); secSendSms.classList.remove('hidden'); secSendSms.classList.add('active'); refreshNoticePage(); });
}

if(closeModal) { closeModal.addEventListener('click', () => { historyModal.classList.add('hidden'); }); }
if(closeEditModal) { closeEditModal.addEventListener('click', () => { editModal.classList.add('hidden'); }); }
if(closeDueModal) { closeDueModal.addEventListener('click', () => { dueModal.classList.add('hidden'); }); }

/* =====================================================
   ROUTER — gives every page and modal its own URL
   so the browser Back / Forward buttons work.
     #/dashboard            #/add-tenant        #/tenant-list
     #/collect-rent         #/collect-advance   #/settings
     #/send-sms             (Send SMS / Notice page)
     #/tenant-list/history  (payment history modal open)
     #/tenant-list/history/due   (pay-due modal on top of it)
     #/tenant-list/edit     (edit tenant modal open)
   The existing click handlers still do the real work of showing a page;
   the router only records each move in the browser history.
   ===================================================== */
const Router = (function () {
    const routes = {
        'dashboard': linkDashboard,
        'add-tenant': linkAddTenant,
        'tenant-list': linkTenantList,
        'collect-rent': linkCollectRent,
        'collect-advance': linkCollectAdvance,
        'settings': linkSettings,
        'send-sms': linkSendSms
    };
    // The "Send SMS to tenant" card (#sms-modal) is deliberately not tracked here:
    // it opens right after the Pay Due modal closes, and that close already
    // triggers history.back(), which would immediately close the SMS card again.
    const modalMap = { history: historyModal, edit: editModal, due: dueModal };
    const BASE_TITLE = 'Tenant Management System';

    let currentPage = 'dashboard';
    let modalStack = [];       // names of open modals, bottom to top
    let loggedIn = false;
    let applying = false;      // true while the router itself is clicking a link
    let returnTo = null;       // page asked for in the URL before sign-in (deep link)

    const urlFor = () => '#/' + currentPage + modalStack.map(n => '/' + n).join('');
    const parseHash = () => {
        const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
        return { page: parts[0], modals: parts.slice(1) };
    };
    const isOpen = (el) => !!el && !el.classList.contains('hidden');

    function setTitle(key) {
        const link = routes[key];
        const t = link && link.dataset.title;
        document.title = t ? t + ' · ' + BASE_TITLE : BASE_TITLE;
    }

    // A sidebar / quick-action click -> record a new history entry
    Object.entries(routes).forEach(([key, link]) => {
        if (!link) return;
        link.addEventListener('click', () => {
            currentPage = key;
            modalStack = [];
            setTitle(key);
            if (applying || !loggedIn) return;
            if (location.hash !== urlFor()) history.pushState(null, '', urlFor());
        });
    });

    // A modal opened -> push an entry; a modal closed -> step back one entry
    const wasOpen = {};
    Object.entries(modalMap).forEach(([name, el]) => { wasOpen[name] = isOpen(el); });

    const modalObserver = new MutationObserver(() => {
        Object.entries(modalMap).forEach(([name, el]) => {
            const open = isOpen(el);
            if (open === wasOpen[name]) return;
            wasOpen[name] = open;
            if (open) {
                modalStack.push(name);
                history.pushState(null, '', urlFor());
            } else {
                const i = modalStack.lastIndexOf(name);
                if (i === -1) return;
                modalStack.splice(i, 1);
                history.back();
            }
        });
    });
    Object.values(modalMap).forEach(el => {
        if (el) modalObserver.observe(el, { attributes: true, attributeFilter: ['class'] });
    });

    // Back / Forward / manual edit of the address bar
    window.addEventListener('popstate', () => {
        if (!loggedIn) return;
        const { page, modals } = parseHash();
        const key = routes[page] ? page : 'dashboard';

        if (key !== currentPage) {
            applying = true;
            routes[key].click();
            applying = false;
        }

        // Close every modal the URL no longer lists (state is synced right away
        // so the observer above does not call history.back() a second time).
        Object.entries(modalMap).forEach(([name, el]) => {
            if (el && isOpen(el) && !modals.includes(name)) el.classList.add('hidden');
            wasOpen[name] = isOpen(el);
        });
        modalStack = modalStack.filter(n => isOpen(modalMap[n]));

        // URL names a modal that is not open (e.g. Forward onto it): tidy the URL
        if (location.hash !== urlFor()) history.replaceState(null, '', urlFor());
    });

    return {
        // called when a user is signed in
        start() {
            loggedIn = true;
            let { page } = parseHash();
            if (!routes[page] && returnTo) page = returnTo;
            returnTo = null;
            const key = routes[page] ? page : 'dashboard';
            if (key !== currentPage) {
                applying = true;
                routes[key].click();
                applying = false;
            }
            modalStack = [];
            setTitle(key);
            // replace (not push) so the login screen never sits in the Back stack
            history.replaceState(null, '', urlFor());
        },
        // called when the user is signed out
        stop() {
            // Opened a link like /#/settings while signed out: remember it for after login.
            // After an explicit logout (loggedIn was true) start fresh on the dashboard.
            const wasLoggedIn = loggedIn;
            const { page } = parseHash();
            returnTo = (!wasLoggedIn && routes[page]) ? page : null;
            loggedIn = false;
            modalStack = [];
            Object.entries(modalMap).forEach(([name, el]) => {
                if (el) el.classList.add('hidden');
                wasOpen[name] = false;
            });
            history.replaceState(null, '', '#/login');
            document.title = 'Sign in · ' + BASE_TITLE;
        }
    };
})();

function checkGuest() {
    if(isGuestMode) {
        alert("You are in Guest Mode! Modifying data is disabled.");
        return true;
    }
    return false;
}

// Settings field id -> key in settings/config.smsTemplates
const TEMPLATE_FIELDS = {
    'setting-tpl-rent': 'rent',
    'setting-tpl-advance': 'advance',
    'setting-tpl-paydue': 'payDue',
    'setting-tpl-reminder': 'reminder'
};

function fillSettingsForm() {
    const nameInput = document.getElementById('setting-property-name');
    if (nameInput && globalPropertyName !== "PROPERTY NAME") nameInput.value = globalPropertyName;
    const contactInput = document.getElementById('setting-contact-number');
    if (contactInput) contactInput.value = globalContactNumber;
    Object.entries(TEMPLATE_FIELDS).forEach(([id, key]) => {
        const el = document.getElementById(id);
        if (el) el.value = globalSmsTemplates[key];
    });
}

async function loadSettings() {
    try {
        const docRef = doc(db, "settings", "config");
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
            const data = docSnap.data();
            globalPropertyName = data.propertyName || globalPropertyName;
            globalContactNumber = data.contactNumber || DEFAULT_CONTACT;
            const saved = data.smsTemplates || {};
            globalSmsTemplates = {};
            Object.keys(DEFAULT_TEMPLATES).forEach(key => {
                globalSmsTemplates[key] = saved[key] && saved[key].trim() ? saved[key] : DEFAULT_TEMPLATES[key];
            });
            if (window.UI) window.UI.setProperty(globalPropertyName);
        }
    } catch (error) {}
    fillSettingsForm();
}

if (settingsForm) {
    settingsForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if(checkGuest()) return;
        const submitBtn = settingsForm.querySelector('button[type="submit"]');
        submitBtn.innerText = "Saving...";
        const newName = document.getElementById('setting-property-name').value;
        const contactInput = document.getElementById('setting-contact-number');
        const newContact = (contactInput && contactInput.value.trim()) || DEFAULT_CONTACT;
        const newTemplates = {};
        Object.entries(TEMPLATE_FIELDS).forEach(([id, key]) => {
            const el = document.getElementById(id);
            const value = el ? el.value.trim() : '';
            newTemplates[key] = value || DEFAULT_TEMPLATES[key];
        });
        try {
            await setDoc(doc(db, "settings", "config"), {
                propertyName: newName,
                contactNumber: newContact,
                smsTemplates: newTemplates
            }, { merge: true });
            globalPropertyName = newName;
            globalContactNumber = newContact;
            globalSmsTemplates = newTemplates;
            fillSettingsForm();
            if (window.UI) window.UI.setProperty(newName);
            alert("Settings saved successfully!");
        } catch (error) { alert("Failed to save settings!"); } finally { submitBtn.innerText = "Save settings"; }
    });
}

const btnResetTemplates = document.getElementById('btn-reset-templates');
if (btnResetTemplates) {
    btnResetTemplates.addEventListener('click', () => {
        Object.entries(TEMPLATE_FIELDS).forEach(([id, key]) => {
            const el = document.getElementById(id);
            if (el) el.value = DEFAULT_TEMPLATES[key];
        });
        window.UI.toast("Default templates restored. Press Save settings to keep them.", 'info');
    });
}

/* =====================================================
   SMS — wiring between the Firestore data here and sms.js
   ===================================================== */
function smsSettings() {
    return { propertyName: globalPropertyName, contactNumber: globalContactNumber, templates: globalSmsTemplates };
}

// Tenant by id, from the cache or Firestore
async function getTenantInfo(tenantId) {
    if (tenantCache.has(tenantId)) return tenantCache.get(tenantId);
    const snap = await getDoc(doc(db, "tenants", tenantId));
    if (!snap.exists()) return null;
    const tenant = { id: snap.id, ...snap.data() };
    tenantCache.set(tenantId, tenant);
    return tenant;
}

// All tenants for the Send SMS / Notice page
async function getTenantsForSms() {
    if (isGuestMode) {
        return [
            { id: 'demo1', name: 'Demo Tenant 1', phone: '01700000000', status: 'active' },
            { id: 'demo2', name: 'Demo Tenant 2', phone: '01900000000', status: 'active' },
            { id: 'demo3', name: 'Demo Tenant 3', phone: '01500000000', status: 'inactive' }
        ];
    }
    const snap = await getDocs(collection(db, "tenants"));
    const list = [];
    snap.forEach(d => {
        const tenant = { id: d.id, ...d.data() };
        tenantCache.set(d.id, tenant);
        list.push(tenant);
    });
    return list.sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

// One sms_logs entry, written when the admin opens the SMS app / WhatsApp
async function logSms(entry) {
    if (isGuestMode) return;
    await addDoc(collection(db, "sms_logs"), {
        tenantId: entry.tenantId || null,
        tenantName: entry.tenantName || '',
        phone: entry.phone,
        message: entry.message,
        type: entry.type,
        channel: entry.channel || 'sms',
        status: 'opened',          // the app can't confirm delivery
        timestamp: serverTimestamp(),
        sentBy: auth.currentUser ? auth.currentUser.uid : null
    });
}

async function getSmsLogs() {
    if (isGuestMode) {
        const now = Date.now();
        return [
            { type: 'payment', tenantName: 'Demo Tenant 1', phone: '+8801700000000', channel: 'sms', date: new Date(now - 3600e3),
              message: 'ধন্যবাদ! আপনার December 2026 এর ভাড়া 9,000 টাকা গ্রহণ করা হয়েছে।\nইনভয়েস আইডি: INV-2026-0001' },
            { type: 'announcement', tenantName: 'Demo Tenant 2', phone: '+8801900000000', channel: 'sms', date: new Date(now - 86400e3),
              message: 'প্রিয় Demo Tenant 2, আগামীকাল সকাল 10টা থেকে 12টা পর্যন্ত পানি সরবরাহ বন্ধ থাকবে।' }
        ];
    }
    const snap = await getDocs(query(collection(db, "sms_logs"), orderBy("timestamp", "desc"), limit(50)));
    const logs = [];
    snap.forEach(d => {
        const data = d.data();
        logs.push({ ...data, date: data.timestamp && data.timestamp.toDate ? data.timestamp.toDate() : null });
    });
    return logs;
}

// Show the "Send SMS to tenant" card after a payment was saved
function offerPaymentSms(kind, tenant, data) {
    if (!tenant) { alert("Payment saved, but the tenant could not be loaded for the SMS."); return; }
    const message = composeSmsMessage(kind, { ...data, name: tenant.name }, smsSettings());
    openSmsComposer({
        tenantId: tenant.id,
        tenantName: tenant.name,
        phone: tenant.phone,
        message,
        type: SMS_LOG_TYPE[kind],
        subtitle: data.invoice ? `Invoice ${data.invoice}` : ''
    });
}

// Show the card pre-filled with the due reminder
function offerReminderSms(tenant, monthLabel, due) {
    if (!tenant) { alert("Tenant not found!"); return; }
    const message = composeSmsMessage('reminder', { month: monthLabel, due, name: tenant.name }, smsSettings());
    openSmsComposer({
        tenantId: tenant.id,
        tenantName: tenant.name,
        phone: tenant.phone,
        message,
        type: SMS_LOG_TYPE.reminder,
        subtitle: 'Due reminder'
    });
}

// Due reminder from one history row
window.sendDueReminder = async function(recordId) {
    if(checkGuest()) return;
    const record = historyRecordMap.get(recordId);
    if (!record || !window.currentHistoryTenant) return;
    try {
        const tenant = await getTenantInfo(window.currentHistoryTenant.id);
        const month = record.recordType === 'advance' ? ADVANCE_MONTH_LABEL : formatMonth(record.rentMonth);
        offerReminderSms(tenant, month, record.dueAmount);
    } catch (error) { alert("Failed to load tenant for the reminder!"); }
}

// Due reminder from the tenant list (all of this tenant's dues)
async function remindTenant(tenantId) {
    if(checkGuest()) return;
    const summary = dueSummary.get(tenantId);
    if (!summary) return;
    const tenant = await getTenantInfo(tenantId);
    if (summary.rentMonths.length) {
        const months = Array.from(new Set(summary.rentMonths)).sort().map(formatMonth).join(', ');
        offerReminderSms(tenant, months, summary.rentDue);
    } else {
        offerReminderSms(tenant, ADVANCE_MONTH_LABEL, summary.advanceDue);
    }
}

// Outstanding dues per tenant, from rent and advance records
async function fetchDueSummary() {
    const map = new Map();
    const [rentSnap, advSnap] = await Promise.all([
        getDocs(collection(db, "rent_records")),
        getDocs(collection(db, "advance_records"))
    ]);
    const add = (record, kind) => {
        const due = Number(record.dueAmount || 0);
        if (due <= 0 || !record.tenantId) return;
        const entry = map.get(record.tenantId) || { total: 0, rentDue: 0, rentMonths: [], advanceDue: 0 };
        entry.total += due;
        if (kind === 'rent') { entry.rentDue += due; entry.rentMonths.push(record.rentMonth); }
        else entry.advanceDue += due;
        map.set(record.tenantId, entry);
    };
    rentSnap.forEach(d => add(d.data(), 'rent'));
    advSnap.forEach(d => add(d.data(), 'advance'));
    return map;
}

initSms({
    isGuest: () => isGuestMode,
    logSms,
    getTenants: getTenantsForSms,
    getSmsLogs,
    getSettings: smsSettings
});

/* =====================================================
   Invoice IDs: INV-2026-7KQ2MX9D / ADV-2026-...
   8 random characters from a 32-letter alphabet (no 0/O/1/I), so about
   1 trillion possible IDs per year: collisions are practically impossible and
   IDs can't be guessed from the public receipt page.
   ===================================================== */
const INVOICE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 32 chars, so byte & 31 is unbiased

function randomInvoiceToken(length = 8) {
    const bytes = crypto.getRandomValues(new Uint8Array(length));
    return Array.from(bytes, b => INVOICE_ALPHABET[b & 31]).join('');
}

// Extra guard: skip an ID that already has a public receipt copy
async function newInvoiceId(prefix) {
    const year = new Date().getFullYear();
    for (let attempt = 0; attempt < 3; attempt++) {
        const id = `${prefix}-${year}-${randomInvoiceToken()}`;
        try {
            const existing = await getDoc(doc(db, "public_receipts", id));
            if (!existing.exists()) return id;
        } catch (error) {
            return id; // the check is optional; the random part alone is enough
        }
    }
    return `${prefix}-${year}-${randomInvoiceToken(10)}`;
}

/* =====================================================
   Public receipt copies (optional security step, see README)
   public_receipts/{invoiceId} holds only what receipt.html shows:
   tenant name and amounts, never phone, NID or tenantId.
   ===================================================== */
function publicReceiptData(type, record, tenantName) {
    const data = {
        invoiceId: record.invoiceId,
        type,
        tenantName: tenantName || 'Tenant',
        dueAmount: Number(record.dueAmount || 0),
        paymentDate: record.paymentDate || '',
        updatedAt: serverTimestamp()
    };
    if (type === 'advance') {
        data.advanceAmount = Number(record.advanceAmount || 0);
    } else {
        data.rentMonth = record.rentMonth || '';
        data.paidAmount = Number(record.paidAmount || 0);
        data.gasBill = record.gasBill !== undefined ? Number(record.gasBill) : 1080;
    }
    return data;
}

// Never throws: a missing copy only means receipt.html falls back to the old lookup
async function writePublicReceipt(type, record, tenantName) {
    if (isGuestMode || !record.invoiceId) return false;
    try {
        await setDoc(doc(db, "public_receipts", record.invoiceId), publicReceiptData(type, record, tenantName));
        return true;
    } catch (error) {
        console.warn("public_receipts write failed", error);
        return false;
    }
}

const btnSyncReceipts = document.getElementById('btn-sync-receipts');
if (btnSyncReceipts) {
    btnSyncReceipts.addEventListener('click', async () => {
        if(checkGuest()) return;
        btnSyncReceipts.disabled = true;
        btnSyncReceipts.innerText = "Publishing...";
        let done = 0, failed = 0;
        try {
            const tenantNames = new Map();
            (await getDocs(collection(db, "tenants"))).forEach(d => tenantNames.set(d.id, d.data().name));
            const jobs = [];
            (await getDocs(collection(db, "rent_records"))).forEach(d => jobs.push(['rent', d.data()]));
            (await getDocs(collection(db, "advance_records"))).forEach(d => jobs.push(['advance', d.data()]));
            for (const [type, record] of jobs) {
                if (!record.invoiceId) continue;
                (await writePublicReceipt(type, record, tenantNames.get(record.tenantId))) ? done++ : failed++;
            }
            alert(failed ? `Published ${done} receipt copies, ${failed} failed. Check the Firestore rules.` : `Published ${done} receipt copies successfully!`);
        } catch (error) {
            alert("Failed to publish receipt copies!");
        } finally {
            btnSyncReceipts.disabled = false;
            btnSyncReceipts.innerText = "Publish copies for existing invoices";
        }
    });
}

// Tenant save korar somoy Email jukto kora holo
if (tenantForm) {
    tenantForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if(checkGuest()) return;
        const submitBtn = tenantForm.querySelector('button[type="submit"]');
        submitBtn.innerText = "Registering...";
        const name = document.getElementById('tenant-name').value;
        const phone = document.getElementById('tenant-phone').value;
        const email = document.getElementById('tenant-email').value; // Get Email
        const nid = document.getElementById('tenant-nid').value;
        const rent = document.getElementById('tenant-rent').value;
        const meter = document.getElementById('tenant-meter').value;
        try {
            await addDoc(collection(db, "tenants"), { 
                name: name, 
                phone: phone, 
                email: email, // Save Email
                nid: nid, 
                rent: Number(rent), 
                meter: meter, 
                status: "active", 
                registrationDate: new Date().toLocaleDateString() 
            });
            alert("New tenant registered successfully!");
            tenantForm.reset();
        } catch (error) {} finally { submitBtn.innerText = "Register Tenant"; }
    });
}

async function loadTenants() {
    if(!tenantTableBody) return;
    tenantTableBody.innerHTML = "<tr><td colspan='5'>Loading Data...</td></tr>";

    if (isGuestMode) {
        if(document.getElementById('total-tenants')) document.getElementById('total-tenants').innerText = "2";
        if(document.getElementById('total-rent')) document.getElementById('total-rent').innerText = "18000";
        tenantTableBody.innerHTML = `
            <tr>
                <td>
                    <strong>Demo Tenant 1</strong> 
                    <span class="status-badge status-active">Active</span> <br>
                    <small style="color: gray;">Meter: 1020304050</small>
                </td>
                <td>01700000000<br><small style="color: gray;">demo1@example.com</small></td>
                <td>N/A</td>
                <td>৳ 9000</td>
                <td>
                    <button class="btn-view" disabled style="opacity:0.5; cursor:not-allowed;">History</button>
                    <button class="btn-edit" disabled style="opacity:0.5; cursor:not-allowed;">Edit</button>
                </td>
            </tr>
            <tr>
                <td>
                    <strong>Demo Tenant 2</strong> 
                    <span class="status-badge status-active">Active</span> <br>
                    <small style="color: gray;">Meter: 5040302010</small>
                </td>
                <td>01900000000<br><small style="color: gray;">demo2@example.com</small></td>
                <td>N/A</td>
                <td>৳ 9000</td>
                <td>
                    <button class="btn-view" disabled style="opacity:0.5; cursor:not-allowed;">History</button>
                    <button class="btn-edit" disabled style="opacity:0.5; cursor:not-allowed;">Edit</button>
                </td>
            </tr>
        `;
        return; 
    }

    try {
        const [querySnapshot, dues] = await Promise.all([
            getDocs(collection(db, "tenants")),
            fetchDueSummary().catch(() => new Map())
        ]);
        dueSummary = dues;
        tenantCache.clear();
        tenantTableBody.innerHTML = "";
        let totalTenants = 0; let totalRent = 0;
        querySnapshot.forEach((doc) => {
            const tenant = doc.data();
            const tenantId = doc.id;
            tenantCache.set(tenantId, { id: tenantId, ...tenant });
            const tenantDue = dueSummary.has(tenantId) ? dueSummary.get(tenantId).total : 0;
            const status = tenant.status || 'active';
            const isActive = status === 'active';
            if (isActive) { totalTenants++; totalRent += tenant.rent; }
            
            const safeNid = tenant.nid || '';
            const safeMeter = tenant.meter || 'N/A';
            const safeEmail = tenant.email || ''; // Read Email
            
            const tr = document.createElement('tr');
            tr.className = isActive ? '' : 'inactive-row';
            tr.innerHTML = `
                <td>
                    <strong>${tenant.name}</strong> 
                    <span class="status-badge ${isActive ? 'status-active' : 'status-inactive'}">${isActive ? 'Active' : 'Inactive'}</span> <br>
                    <small style="color: gray;">Meter: ${safeMeter}</small>
                </td>
                <td>${tenant.phone} <br><small style="color: gray;">${safeEmail}</small></td>
                <td>${safeNid || 'N/A'}</td>
                <td>৳ ${tenant.rent}${tenantDue > 0 ? `<br><small class="due-note">Due ৳ ${tenantDue}</small>` : ''}</td>
                <td>
                    <button class="btn-view" data-id="${tenantId}" data-name="${tenant.name}" data-meter="${safeMeter}">History</button>
                    <button class="btn-edit" data-id="${tenantId}" data-name="${tenant.name}" data-phone="${tenant.phone}" data-email="${safeEmail}" data-nid="${safeNid}" data-rent="${tenant.rent}" data-meter="${safeMeter}">Edit</button>
                    <button class="btn-toggle-status" data-id="${tenantId}" data-status="${status}">${isActive ? 'Deactivate' : 'Activate'}</button>
                    ${tenantDue > 0 ? `<button class="btn-remind" data-id="${tenantId}" title="Send due reminder SMS">Send due reminder</button>` : ''}
                </td>
            `;
            tenantTableBody.appendChild(tr);
        });
        
        if(document.getElementById('total-tenants')) document.getElementById('total-tenants').innerText = totalTenants;
        if(document.getElementById('total-rent')) document.getElementById('total-rent').innerText = totalRent;

        document.querySelectorAll('.btn-view').forEach(button => { 
            button.addEventListener('click', (e) => { 
                loadTenantHistory(e.target.getAttribute('data-id'), e.target.getAttribute('data-name'), e.target.getAttribute('data-meter')); 
            }); 
        });
        tenantTableBody.querySelectorAll('.btn-remind').forEach(button => {
            button.addEventListener('click', () => {
                remindTenant(button.getAttribute('data-id')).catch(() => alert("Failed to load tenant for the reminder!"));
            });
        });
        document.querySelectorAll('.btn-toggle-status').forEach(button => {
            button.addEventListener('click', (e) => { 
                toggleTenantStatus(e.target.getAttribute('data-id'), e.target.getAttribute('data-status')); 
            }); 
        });
        document.querySelectorAll('.btn-edit').forEach(button => {
            button.addEventListener('click', () => {
                openEditModal(
                    button.getAttribute('data-id'), 
                    button.getAttribute('data-name'), 
                    button.getAttribute('data-phone'), 
                    button.getAttribute('data-email'), // Pass Email
                    button.getAttribute('data-nid'), 
                    button.getAttribute('data-rent'), 
                    button.getAttribute('data-meter')
                );
            });
        });
    } catch (error) {}
}

async function toggleTenantStatus(tenantId, currentStatus) {
    if(checkGuest()) return;
    const newStatus = currentStatus === 'active' ? 'inactive' : 'active';
    if(confirm(`Are you sure you want to mark this tenant as ${newStatus}?`)) {
        try { await updateDoc(doc(db, "tenants", tenantId), { status: newStatus }); loadTenants(); } catch(error) {}
    }
}

if (searchTenant) {
    searchTenant.addEventListener('input', function(e) {
        const searchTerm = e.target.value.toLowerCase();
        document.querySelectorAll('#tenant-table-body tr').forEach(row => { row.style.display = row.textContent.toLowerCase().includes(searchTerm) ? '' : 'none'; });
    });
}

function openEditModal(id, name, phone, email, nid, rent, meter) {
    if(!editModal) return;
    document.getElementById('edit-tenant-id').value = id;
    document.getElementById('edit-tenant-name').value = name;
    document.getElementById('edit-tenant-phone').value = phone;
    document.getElementById('edit-tenant-email').value = email; // Populate Email
    document.getElementById('edit-tenant-nid').value = nid;
    document.getElementById('edit-tenant-rent').value = rent;
    document.getElementById('edit-tenant-meter').value = meter !== 'N/A' ? meter : '';
    editModal.classList.remove('hidden');
}

if(editTenantForm) {
    editTenantForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if(checkGuest()) return;
        const submitBtn = editTenantForm.querySelector('button[type="submit"]');
        submitBtn.innerText = "Updating...";
        const tenantId = document.getElementById('edit-tenant-id').value;
        const updatedData = {
            name: document.getElementById('edit-tenant-name').value,
            phone: document.getElementById('edit-tenant-phone').value,
            email: document.getElementById('edit-tenant-email').value, // Update Email
            nid: document.getElementById('edit-tenant-nid').value,
            rent: Number(document.getElementById('edit-tenant-rent').value),
            meter: document.getElementById('edit-tenant-meter').value
        };
        try {
            await updateDoc(doc(db, "tenants", tenantId), updatedData);
            alert("Tenant info updated successfully!");
            editModal.classList.add('hidden');
            loadTenants(); 
        } catch(error) { alert("Update failed!"); } finally { submitBtn.innerText = "Update Tenant Info"; }
    });
}

async function loadTenantHistory(tenantId, tenantName, tenantMeter) {
    if(!historyModal) return;
    historyModal.classList.remove('hidden');
    modalTenantName.innerText = tenantName;
    historyTableBody.innerHTML = "<tr><td colspan='6'>History Loading...</td></tr>";
    
    window.currentHistoryTenant = { id: tenantId, name: tenantName, meter: tenantMeter };

    try {
        const qRent = query(collection(db, "rent_records"), where("tenantId", "==", tenantId));
        const rentSnap = await getDocs(qRent);
        
        const qAdv = query(collection(db, "advance_records"), where("tenantId", "==", tenantId));
        const advSnap = await getDocs(qAdv);
        
        let allRecords = [];

        rentSnap.forEach((doc) => {
            let data = doc.data();
            data.recordId = doc.id;
            data.recordType = 'rent';
            allRecords.push(data);
        });

        advSnap.forEach((doc) => {
            let data = doc.data();
            data.recordId = doc.id;
            data.recordType = 'advance';
            allRecords.push(data);
        });

        allRecords.sort((a, b) => b.timestamp - a.timestamp);
        historyRecordMap = new Map(allRecords.map(r => [r.recordId, r]));

        historyTableBody.innerHTML = ""; 
        if (allRecords.length === 0) { historyTableBody.innerHTML = "<tr><td colspan='6'>No rental or advance history found!</td></tr>"; return; }
        
        allRecords.forEach((record) => {
            const invoiceNo = record.invoiceId || 'N/A'; 
            const isAdvance = record.recordType === 'advance';
            const monthBadge = isAdvance ? '<span class="adv-badge">ADVANCE</span>' : record.rentMonth;
            
            const paidAmt = isAdvance ? record.advanceAmount : record.paidAmount;
            const dueAmt = record.dueAmount !== undefined ? record.dueAmount : 0;
            const gasBillAmt = isAdvance ? 0 : (record.gasBill !== undefined ? record.gasBill : 1080);
            
            let actionButtons = `<button class="btn-print" onclick="printInvoice('${invoiceNo}', '${isAdvance ? 'ADVANCE' : record.rentMonth}', ${paidAmt}, ${gasBillAmt}, ${dueAmt}, '${tenantName}', '${tenantMeter}', '${record.recordType}', '${record.paymentDate}')">Print</button>`;
            
            if (dueAmt > 0) {
                actionButtons += `<button class="btn-pay-due" onclick="openDueModal('${record.recordId}', '${record.recordType}', ${dueAmt}, ${paidAmt})">Pay Due</button>`;
                actionButtons += `<button class="btn-remind" onclick="sendDueReminder('${record.recordId}')" title="Send due reminder SMS">Send due reminder</button>`;
            }

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td class="mono">${invoiceNo}</td>
                <td>${monthBadge}</td>
                <td class="amt-paid">৳ ${paidAmt}</td>
                <td class="${dueAmt > 0 ? 'amt-due' : 'amt-zero'}">৳ ${dueAmt}</td>
                <td>${record.paymentDate}</td>
                <td>${actionButtons}</td>
            `;
            historyTableBody.appendChild(tr);
        });
    } catch (error) {}
}

window.openDueModal = function(recordId, recordType, currentDue, currentPaid) {
    if(checkGuest()) return;
    document.getElementById('due-record-id').value = recordId;
    document.getElementById('due-record-type').value = recordType;
    document.getElementById('due-current-due').value = currentDue;
    document.getElementById('due-current-paid').value = currentPaid;
    document.getElementById('current-due-display').innerText = currentDue;
    document.getElementById('pay-due-amount').value = '';
    document.getElementById('pay-due-amount').max = currentDue; 
    dueModal.classList.remove('hidden');
}

if(dueForm) {
    dueForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if(checkGuest()) return;
        
        const submitBtn = dueForm.querySelector('button[type="submit"]');
        submitBtn.innerText = "Updating...";
        
        const recordId = document.getElementById('due-record-id').value;
        const recordType = document.getElementById('due-record-type').value;
        const payAmount = Number(document.getElementById('pay-due-amount').value);
        const currentDue = Number(document.getElementById('due-current-due').value);
        const currentPaid = Number(document.getElementById('due-current-paid').value);
        
        if (payAmount > currentDue) {
            alert("Payment cannot be more than the due amount!");
            submitBtn.innerText = "Update Payment";
            return;
        }

        const newDue = currentDue - payAmount;
        const newPaid = currentPaid + payAmount;
        const collectionName = recordType === 'rent' ? 'rent_records' : 'advance_records';
        // keep what the SMS needs before the history list reloads
        const record = historyRecordMap.get(recordId);
        const historyTenant = window.currentHistoryTenant;

        try {
            if(recordType === 'rent') {
                await updateDoc(doc(db, collectionName, recordId), { paidAmount: newPaid, dueAmount: newDue });
            } else {
                await updateDoc(doc(db, collectionName, recordId), { advanceAmount: newPaid, dueAmount: newDue });
            }
            alert("Due payment updated successfully!");
            dueModal.classList.add('hidden');

            if (window.currentHistoryTenant) {
                loadTenantHistory(window.currentHistoryTenant.id, window.currentHistoryTenant.name, window.currentHistoryTenant.meter);
            }

            if (record && historyTenant) {
                const updated = recordType === 'rent'
                    ? { ...record, paidAmount: newPaid, dueAmount: newDue }
                    : { ...record, advanceAmount: newPaid, dueAmount: newDue };
                writePublicReceipt(recordType, updated, historyTenant.name);
                const tenant = await getTenantInfo(historyTenant.id).catch(() => null);
                offerPaymentSms('payDue', tenant, { invoice: record.invoiceId, rentMonth: record.rentMonth, paid: payAmount, due: newDue });
            }
        } catch(error) { alert("Failed to update due!"); } finally { submitBtn.innerText = "Record payment"; }
    });
}

window.printInvoice = function(invoiceNo, month, paidAmount, gasBillAmt, dueAmount, tenantName, tenantMeter, type, recordDate) {
    const titleElement = document.getElementById('inv-property-title');
    if(titleElement) titleElement.innerText = globalPropertyName;

    const realTime = new Date().toLocaleTimeString();
    const finalTotal = Number(paidAmount) + Number(gasBillAmt);

    document.getElementById('inv-no').innerText = invoiceNo;
    document.getElementById('inv-date').innerText = recordDate; 
    document.getElementById('inv-time').innerText = realTime;
    document.getElementById('inv-tenant-name').innerText = tenantName;
    document.getElementById('inv-month').innerText = month;
    
    document.getElementById('inv-rent').innerText = paidAmount;
    document.getElementById('inv-total-paid').innerText = finalTotal;
    document.getElementById('inv-meter').innerText = tenantMeter; 

    const receiptType = document.getElementById('inv-receipt-type');
    const rentLabel = document.getElementById('inv-rent-label');
    const gasRow = document.getElementById('inv-gas-row');
    const dueRow = document.getElementById('inv-due-row');

    if (type === 'advance') {
        if(receiptType) receiptType.innerText = "ADVANCE PAYMENT RECEIPT";
        if(rentLabel) rentLabel.innerText = "ADVANCE AMOUNT";
        if(gasRow) gasRow.style.display = 'none'; 
        if(dueRow) {
            dueRow.style.display = ''; 
            const advDueStr = (dueAmount !== undefined && dueAmount !== null) ? dueAmount : 0;
            document.getElementById('inv-due').innerText = advDueStr;
        }
    } else {
        if(receiptType) receiptType.innerText = "RENT PAYMENT RECEIPT";
        if(rentLabel) rentLabel.innerText = "RENT AMOUNT";
        if(gasRow) {
            gasRow.style.display = ''; 
            document.getElementById('inv-gas-bill').innerText = gasBillAmt;
        }
        if(dueRow) {
            dueRow.style.display = ''; 
            document.getElementById('inv-due').innerText = dueAmount;
        }
    }

    const qrUrl = receiptUrl(invoiceNo); // same URL the SMS {link} uses (sms.js)
    document.getElementById('qr-code-img').src = `https://api.qrserver.com/v1/create-qr-code/?size=100x100&data=${encodeURIComponent(qrUrl)}`;

    setTimeout(() => { window.print(); }, 500);
}

async function populateTenantDropdowns() {
    if(selectTenant) selectTenant.innerHTML = '<option value="">-- Select Tenant --</option>';
    if(selectAdvanceTenant) selectAdvanceTenant.innerHTML = '<option value="">-- Select Tenant --</option>';
    
    if (isGuestMode) {
        const opt1 = document.createElement('option');
        opt1.value = "dummy1"; opt1.textContent = "Demo Tenant 1 (Meter: 1020304050)";
        if(selectTenant) selectTenant.appendChild(opt1.cloneNode(true));
        if(selectAdvanceTenant) selectAdvanceTenant.appendChild(opt1);
        return; 
    }

    try {
        const querySnapshot = await getDocs(collection(db, "tenants"));
        querySnapshot.forEach((doc) => {
            const tenant = doc.data();
            if (tenant.status !== 'inactive') {
                const opt1 = document.createElement('option');
                opt1.value = doc.id; opt1.textContent = `${tenant.name} (Meter: ${tenant.meter || 'N/A'})`;
                if(selectTenant) selectTenant.appendChild(opt1);
                
                const opt2 = document.createElement('option');
                opt2.value = doc.id; opt2.textContent = `${tenant.name} (Meter: ${tenant.meter || 'N/A'})`;
                if(selectAdvanceTenant) selectAdvanceTenant.appendChild(opt2);
            }
        });
    } catch (error) {}
}

if (rentForm) {
    rentForm.addEventListener('submit', async (e) => {
        e.preventDefault(); 
        if(checkGuest()) return;
        const submitBtn = rentForm.querySelector('button[type="submit"]');
        submitBtn.innerText = "Saving Record...";
        const tenantId = document.getElementById('select-tenant').value;
        const rentMonth = document.getElementById('rent-month').value;
        const paidAmount = document.getElementById('paid-amount').value;
        const dueAmount = document.getElementById('due-amount').value;
        
        const includeGas = document.getElementById('include-gas-bill').checked;
        const gasAmount = includeGas ? 1080 : 0;

        if (!tenantId) { alert("Please select a tenant!"); submitBtn.innerText = "Save Rent Record"; return; }

        const generatedInvoiceId = await newInvoiceId('INV');
        try {
            const rentRecord = {
                tenantId: tenantId,
                invoiceId: generatedInvoiceId,
                rentMonth: rentMonth,
                paidAmount: Number(paidAmount),
                gasBill: gasAmount,
                dueAmount: Number(dueAmount),
                paymentDate: new Date().toLocaleDateString(),
                timestamp: new Date()
            };
            await addDoc(collection(db, "rent_records"), rentRecord);
            alert(`Rent saved successfully! Invoice No: ${generatedInvoiceId}`);
            rentForm.reset();

            const tenant = await getTenantInfo(tenantId).catch(() => null);
            writePublicReceipt('rent', rentRecord, tenant && tenant.name);
            offerPaymentSms('rent', tenant, { invoice: generatedInvoiceId, rentMonth, paid: rentRecord.paidAmount, due: rentRecord.dueAmount });
        } catch (error) { alert("Failed to save rent record!"); } finally { submitBtn.innerText = "Save rent record"; }
    });
}

if (advanceForm) {
    advanceForm.addEventListener('submit', async (e) => {
        e.preventDefault(); 
        if(checkGuest()) return;
        const submitBtn = advanceForm.querySelector('button[type="submit"]');
        submitBtn.innerText = "Saving Advance...";
        const tenantId = document.getElementById('select-advance-tenant').value;
        const advanceAmount = document.getElementById('advance-amount').value;
        const advanceDue = document.getElementById('advance-due').value;

        if (!tenantId) { alert("Please select a tenant!"); submitBtn.innerText = "Save Advance Record"; return; }

        const generatedInvoiceId = await newInvoiceId('ADV');

        try {
            const advanceRecord = {
                tenantId: tenantId,
                invoiceId: generatedInvoiceId,
                advanceAmount: Number(advanceAmount),
                dueAmount: Number(advanceDue),
                paymentDate: new Date().toLocaleDateString(),
                timestamp: new Date()
            };
            await addDoc(collection(db, "advance_records"), advanceRecord);
            alert(`Advance saved successfully! Invoice No: ${generatedInvoiceId}`);
            advanceForm.reset();

            const tenant = await getTenantInfo(tenantId).catch(() => null);
            writePublicReceipt('advance', advanceRecord, tenant && tenant.name);
            offerPaymentSms('advance', tenant, { invoice: generatedInvoiceId, paid: advanceRecord.advanceAmount, due: advanceRecord.dueAmount });
        } catch (error) { alert("Failed to save advance record!"); } finally { submitBtn.innerText = "Save advance record"; }
    });
}
