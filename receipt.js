import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getFirestore, collection, getDocs, query, where, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";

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

// URL theke Invoice ID ber kora (e.g. ?inv=INV-2024-1234)
const urlParams = new URLSearchParams(window.location.search);
const invNo = urlParams.get('inv');

// 1) Public copy: public_receipts/{invoiceId} holds only invoice data + tenant name.
//    Works with both the current and the secure Firestore rules.
async function findPublicReceipt(invoiceId) {
    try {
        const snap = await getDoc(doc(db, "public_receipts", invoiceId));
        return snap.exists() ? snap.data() : null;
    } catch (error) {
        console.warn("public_receipts lookup failed", error);
        return null;
    }
}

// 2) Old lookup straight from the records. Only works while anonymous users may
//    read rent_records / advance_records / tenants (step 1 rules); the secure
//    rules block it, and then only the public copy above is used.
async function findLegacyReceipt(invoiceId) {
    try {
        let recordData = null;
        let type = 'rent';

        // Rent Records-e khujbe
        const rentSnap = await getDocs(query(collection(db, "rent_records"), where("invoiceId", "==", invoiceId)));
        if (!rentSnap.empty) {
            recordData = rentSnap.docs[0].data();
        } else {
            // Na pele Advance Records-e khujbe
            const advSnap = await getDocs(query(collection(db, "advance_records"), where("invoiceId", "==", invoiceId)));
            if (!advSnap.empty) {
                recordData = advSnap.docs[0].data();
                type = 'advance';
            }
        }
        if (!recordData) return null;

        // Tenant-er naam ber kora
        const tenantDoc = await getDoc(doc(db, "tenants", recordData.tenantId));
        const tenantName = tenantDoc.exists() ? tenantDoc.data().name : "Unknown Tenant";
        return { ...recordData, type, tenantName };
    } catch (error) {
        console.warn("legacy receipt lookup failed", error);
        return null;
    }
}

async function verifyInvoice() {
    if(!invNo) {
        document.getElementById('loading').innerText = "Invalid Invoice URL!";
        return;
    }

    try {
        // Guest hishebe login kora; public_receipts doesn't need it, the old lookup does
        try { await signInAnonymously(auth); } catch (error) { console.warn("anonymous sign-in failed", error); }

        const recordData = (await findPublicReceipt(invNo)) || (await findLegacyReceipt(invNo));

        if (!recordData) {
            document.getElementById('loading').innerText = "Invoice not found or deleted!";
            return;
        }

        // Page-e Data set kora
        document.getElementById('loading').style.display = 'none';
        document.getElementById('receipt-content').style.display = 'block';
        // Saved PDF gets a useful file name
        document.title = `${invNo} · Shiraji Villa`;

        // Meter image section unhide korar logic
        const meterInfo = document.getElementById('meter-info-card');
        if (meterInfo) {
            meterInfo.style.display = 'block';
        }

        document.getElementById('r-inv').innerText = invNo;
        document.getElementById('r-date').innerText = recordData.paymentDate;
        document.getElementById('r-tenant').innerText = recordData.tenantName || "Unknown Tenant";

        if(recordData.type === 'advance') {
            document.getElementById('r-month').innerText = "ADVANCE PAYMENT";

            const gasLine = document.getElementById('r-gas-line');
            if (gasLine) gasLine.style.display = 'none';

            // Undefined fix kora hoyeche
            const advDue = recordData.dueAmount !== undefined ? recordData.dueAmount : 0;
            document.getElementById('r-due').innerText = "৳ " + advDue;
            document.getElementById('r-total').innerText = recordData.advanceAmount;
        } else {
            document.getElementById('r-month').innerText = recordData.rentMonth;
            const gasBill = recordData.gasBill !== undefined ? recordData.gasBill : 1080;
            document.getElementById('r-gas').innerText = "৳ " + gasBill;

            // Undefined fix kora hoyeche
            const rentDue = recordData.dueAmount !== undefined ? recordData.dueAmount : 0;
            document.getElementById('r-due').innerText = "৳ " + rentDue;

            document.getElementById('r-total').innerText = Number(recordData.paidAmount) + gasBill;
        }

    } catch (error) {
        console.error(error);
        document.getElementById('loading').innerText = "Error verifying invoice!";
    }
}

verifyInvoice();
