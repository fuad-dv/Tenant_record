import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getFirestore, collection, addDoc, getDocs, query, where, doc, updateDoc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js"; 
import { getAuth, signInWithEmailAndPassword, signInAnonymously, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";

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
let isGuestMode = false;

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

const secDashboard = document.getElementById('sec-dashboard');
const secAddTenant = document.getElementById('sec-add-tenant');
const secTenantList = document.getElementById('sec-tenant-list');
const secCollectRent = document.getElementById('sec-collect-rent');
const secCollectAdvance = document.getElementById('sec-collect-advance'); 
const secSettings = document.getElementById('sec-settings'); 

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

if(closeModal) { closeModal.addEventListener('click', () => { historyModal.classList.add('hidden'); }); }
if(closeEditModal) { closeEditModal.addEventListener('click', () => { editModal.classList.add('hidden'); }); }
if(closeDueModal) { closeDueModal.addEventListener('click', () => { dueModal.classList.add('hidden'); }); }

/* =====================================================
   ROUTER — gives every page and modal its own URL
   so the browser Back / Forward buttons work.
     #/dashboard            #/add-tenant        #/tenant-list
     #/collect-rent         #/collect-advance   #/settings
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
        'settings': linkSettings
    };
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

async function loadSettings() {
    try {
        const docRef = doc(db, "settings", "config");
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
            globalPropertyName = docSnap.data().propertyName;
            if(document.getElementById('setting-property-name')) {
                document.getElementById('setting-property-name').value = globalPropertyName;
            }
            if (window.UI) window.UI.setProperty(globalPropertyName);
        }
    } catch (error) {}
}

if (settingsForm) {
    settingsForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if(checkGuest()) return;
        const submitBtn = settingsForm.querySelector('button[type="submit"]');
        submitBtn.innerText = "Saving...";
        const newName = document.getElementById('setting-property-name').value;
        try {
            await setDoc(doc(db, "settings", "config"), { propertyName: newName }, { merge: true });
            globalPropertyName = newName;
            if (window.UI) window.UI.setProperty(newName);
            alert("Settings saved successfully!");
        } catch (error) {} finally { submitBtn.innerText = "Save Settings"; }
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
        const querySnapshot = await getDocs(collection(db, "tenants"));
        tenantTableBody.innerHTML = ""; 
        let totalTenants = 0; let totalRent = 0;
        querySnapshot.forEach((doc) => {
            const tenant = doc.data();
            const tenantId = doc.id; 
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
                <td>৳ ${tenant.rent}</td>
                <td>
                    <button class="btn-view" data-id="${tenantId}" data-name="${tenant.name}" data-meter="${safeMeter}">History</button>
                    <button class="btn-edit" data-id="${tenantId}" data-name="${tenant.name}" data-phone="${tenant.phone}" data-email="${safeEmail}" data-nid="${safeNid}" data-rent="${tenant.rent}" data-meter="${safeMeter}">Edit</button>
                    <button class="btn-toggle-status" data-id="${tenantId}" data-status="${status}">${isActive ? 'Deactivate' : 'Activate'}</button>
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
        } catch(error) { alert("Failed to update due!"); } finally { submitBtn.innerText = "Update Payment"; }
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

    const qrUrl = `https://tenant-record-three.vercel.app/receipt.html?inv=${invoiceNo}`;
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

        const year = new Date().getFullYear();
        const randomNum = Math.floor(1000 + Math.random() * 9000); 
        const generatedInvoiceId = `INV-${year}-${randomNum}`;
        try {
            await addDoc(collection(db, "rent_records"), { 
                tenantId: tenantId, 
                invoiceId: generatedInvoiceId, 
                rentMonth: rentMonth, 
                paidAmount: Number(paidAmount), 
                gasBill: gasAmount,
                dueAmount: Number(dueAmount), 
                paymentDate: new Date().toLocaleDateString(), 
                timestamp: new Date() 
            });
            alert(`Rent saved successfully! Invoice No: ${generatedInvoiceId}`);
            rentForm.reset(); 
        } catch (error) {} finally { submitBtn.innerText = "Save Rent Record"; }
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

        const year = new Date().getFullYear();
        const randomNum = Math.floor(1000 + Math.random() * 9000); 
        const generatedInvoiceId = `ADV-${year}-${randomNum}`;

        try {
            await addDoc(collection(db, "advance_records"), { 
                tenantId: tenantId, 
                invoiceId: generatedInvoiceId,
                advanceAmount: Number(advanceAmount), 
                dueAmount: Number(advanceDue),
                paymentDate: new Date().toLocaleDateString(), 
                timestamp: new Date() 
            });
            alert(`Advance saved successfully! Invoice No: ${generatedInvoiceId}`);
            advanceForm.reset(); 
        } catch (error) {} finally { submitBtn.innerText = "Save Advance Record"; }
    });
}
