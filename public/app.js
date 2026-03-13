document.addEventListener('DOMContentLoaded', () => {
    // --- State Management ---
    let currentUser = null;
    let companySettings = {};
    let customers = [];
    let currentView = 'dashboard-view';

    // --- Selectors ---
    const loginView = document.getElementById('login-view');
    const appShell = document.getElementById('app-shell');
    const loginForm = document.getElementById('login-form');
    const navItems = document.querySelectorAll('.nav-item');
    const viewSections = document.querySelectorAll('.view-section');

    // --- Init ---
    checkAuth();
    loadSettings();

    // --- Authentication ---
    async function checkAuth() {
        try {
            const res = await fetch('/api/auth/me');
            const data = await res.json();
            if (data.authenticated) {
                showApp();
            } else {
                showLogin();
            }
        } catch (e) { showLogin(); }
    }

    function showLogin() {
        loginView.style.display = 'flex';
        appShell.style.display = 'none';
        document.body.style.overflow = 'hidden';
    }

    function showApp() {
        loginView.style.display = 'none';
        appShell.style.display = 'flex';
        document.body.style.overflow = 'auto';
        switchView('dashboard-view');
        updateFBRStatus();
    }

    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = document.getElementById('username').value;
        const password = document.getElementById('password').value;
        const errorEl = document.getElementById('login-error');

        try {
            const res = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });
            const data = await res.json();
            if (data.success) {
                showApp();
            } else {
                errorEl.style.display = 'block';
            }
        } catch (e) {
            errorEl.style.display = 'block';
        }
    });

    document.getElementById('logout-btn').addEventListener('click', async () => {
        await fetch('/api/auth/logout', { method: 'POST' });
        location.reload();
    });

    // --- Routing ---
    function switchView(viewId) {
        viewSections.forEach(s => s.classList.remove('active'));
        navItems.forEach(n => n.classList.remove('active'));
        
        const targetView = document.getElementById(viewId);
        if (targetView) targetView.classList.add('active');
        
        const targetNav = document.querySelector(`.nav-item[data-view="${viewId}"]`);
        if (targetNav) targetNav.classList.add('active');

        currentView = viewId;
        
        // Load data specific to view
        if (viewId === 'dashboard-view') loadDashboard();
        if (viewId === 'customers-view') loadCustomers();
        if (viewId === 'new-invoice-view') initNewInvoice();
        if (viewId === 'history-view') loadInvoiceHistory();
        if (viewId === 'settings-view') loadSettings();
        if (viewId === 'ledger-view') initLedger();
    }

    navItems.forEach(item => {
        item.addEventListener('click', () => switchView(item.dataset.view));
    });

    // --- Data Loading ---
    async function loadSettings() {
        try {
            const res = await fetch('/api/settings');
            companySettings = await res.json();
            updateUIWithSettings();
        } catch (e) {}
    }

    function updateUIWithSettings() {
        const els = {
            'co-address': companySettings.address,
            'co-phone': `Tel: ${companySettings.phone}`,
            'co-email': `Email: ${companySettings.email}`,
            'co-ntn': companySettings.ntn,
            'co-gst': companySettings.gst_number,
            'co-bank': companySettings.bank_details
        };
        for (const [id, val] of Object.entries(els)) {
            const el = document.getElementById(id);
            if (el) el.innerText = val || '';
        }
    }

    async function updateFBRStatus() {
        try {
            const res = await fetch('/api/health');
            const data = await res.json();
            const dot = document.getElementById('fbr-status-dot');
            const text = document.getElementById('fbr-status-text');
            if (data.fbr_connected) {
                dot.className = 'status-dot dot-green';
                text.innerText = `${data.fbr_environment} Connected`;
            } else {
                dot.className = 'status-dot dot-red';
                text.innerText = 'Not Connected';
            }
        } catch (e) {}
    }

    // --- Dashboard ---
    async function loadDashboard() {
        try {
            const res = await fetch('/api/dashboard/stats');
            const data = await res.json();
            
            const statsGrid = document.getElementById('dashboard-stats');
            statsGrid.innerHTML = `
                <div class="stat-card">
                    <div class="stat-label">Total Customers</div>
                    <div class="stat-value">${data.totalCustomers}</div>
                </div>
                <div class="stat-card">
                    <div class="stat-label">Invoices (Month)</div>
                    <div class="stat-value">${data.invoicesThisMonth}</div>
                </div>
                <div class="stat-card">
                    <div class="stat-label">Revenue (Month)</div>
                    <div class="stat-value">Rs. ${parseFloat(data.revenueThisMonth).toLocaleString()}</div>
                </div>
                <div class="stat-card" style="border-bottom-color: var(--accent-color);">
                    <div class="stat-label">GST Collected</div>
                    <div class="stat-value">Rs. ${parseFloat(data.gstCollectedThisMonth || 0).toLocaleString()}</div>
                </div>
                <div class="stat-card" style="border-bottom-color: var(--danger-color);">
                    <div class="stat-label">Pending Payments</div>
                    <div class="stat-value">Rs. ${parseFloat(data.pendingPayments || 0).toLocaleString()}</div>
                </div>
                <div class="stat-card" style="border-bottom-color: var(--success-color);">
                    <div class="stat-label">FBR Today</div>
                    <div class="stat-value">${data.fbrSubmissionsToday}</div>
                </div>
            `;

            const recentTbody = document.querySelector('#recent-invoices-table tbody');
            recentTbody.innerHTML = data.recentInvoices.map(inv => `
                <tr>
                    <td>${inv.invoice_number}</td>
                    <td>${inv.customer_name}</td>
                    <td>${new Date(inv.invoice_date).toLocaleDateString()}</td>
                    <td>${parseFloat(inv.grand_total).toFixed(2)}</td>
                    <td><span class="badge badge-${inv.payment_status.toLowerCase()}">${inv.payment_status}</span></td>
                    <td><span class="badge ${inv.fbr_status === 'Submitted' ? 'badge-paid' : 'badge-unpaid'}">${inv.fbr_status}</span></td>
                    <td><button class="btn btn-outline btn-sm" onclick="viewInvoice(${inv.id})">View</button></td>
                </tr>
            `).join('');

            const topTbody = document.querySelector('#top-customers-table tbody');
            topTbody.innerHTML = data.topCustomers.map(c => `
                <tr>
                    <td>${c.name}</td>
                    <td><strong>Rs. ${parseFloat(c.total_business).toLocaleString()}</strong></td>
                </tr>
            `).join('');

        } catch (e) {}
    }

    // --- Customers ---
    async function loadCustomers() {
        const res = await fetch('/api/customers');
        customers = await res.json();
        renderCustomerTable(customers);
    }

    function renderCustomerTable(data) {
        const tbody = document.querySelector('#customers-table tbody');
        tbody.innerHTML = data.map(c => `
            <tr>
                <td>${c.name}</td>
                <td>${c.company_name || '-'}</td>
                <td>${c.phone || '-'}</td>
                <td>${c.ntn_cnic || '-'}</td>
                <td><span class="badge badge-outline">${c.customer_type}</span></td>
                <td style="color: ${c.balance > 0 ? 'var(--danger-color)' : 'var(--success-color)'}; font-weight: 600;">
                    ${parseFloat(Math.abs(c.balance)).toFixed(2)} ${c.balance >= 0 ? 'DR' : 'CR'}
                </td>
                <td>
                    <button class="btn btn-outline btn-sm" onclick="viewCustomerStatement(${c.id})">Statement</button>
                    <button class="btn btn-outline btn-sm" onclick="editCustomer(${c.id})">Edit</button>
                </td>
            </tr>
        `).join('');
    }

    document.getElementById('customer-search').addEventListener('input', (e) => {
        const term = e.target.value.toLowerCase();
        const filtered = customers.filter(c => 
            c.name.toLowerCase().includes(term) || 
            (c.company_name && c.company_name.toLowerCase().includes(term))
        );
        renderCustomerTable(filtered);
    });

    document.getElementById('add-customer-btn').addEventListener('click', () => showCustomerModal());
    document.getElementById('quick-add-customer').addEventListener('click', () => showCustomerModal(true));

    function showCustomerModal(isQuickAdd = false) {
        const modal = document.getElementById('global-modal');
        const title = document.getElementById('modal-title');
        const body = document.getElementById('modal-body');
        
        title.innerText = 'Add New Customer';
        body.innerHTML = `
            <form id="customer-form">
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px;">
                    <div>
                        <label>Customer Name *</label>
                        <input type="text" name="name" required class="form-control">
                    </div>
                    <div>
                        <label>Company Name</label>
                        <input type="text" name="company_name" class="form-control">
                    </div>
                    <div>
                        <label>Phone Number</label>
                        <input type="text" name="phone" class="form-control">
                    </div>
                    <div>
                        <label>Mobile Number</label>
                        <input type="text" name="mobile" class="form-control">
                    </div>
                    <div>
                        <label>Email</label>
                        <input type="email" name="email" class="form-control">
                    </div>
                    <div>
                        <label>NTN or CNIC</label>
                        <input type="text" name="ntn_cnic" class="form-control">
                    </div>
                    <div>
                        <label>Customer Type</label>
                        <select name="customer_type" class="form-control">
                            <option value="Unregistered">Unregistered</option>
                            <option value="Registered">Registered</option>
                        </select>
                    </div>
                    <div>
                        <label>Province</label>
                        <select name="province" class="form-control">
                            <option value="Islamabad">Islamabad</option>
                            <option value="Punjab">Punjab</option>
                            <option value="Sindh">Sindh</option>
                            <option value="KPK">KPK</option>
                            <option value="Balochistan">Balochistan</option>
                        </select>
                    </div>
                </div>
                <div style="margin-top: 15px;">
                    <label>Full Address</label>
                    <input type="text" name="address" class="form-control">
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-top: 15px;">
                    <div>
                        <label>City</label>
                        <input type="text" name="city" class="form-control">
                    </div>
                    <div>
                        <label>Opening Balance (DR + / CR -)</label>
                        <input type="number" name="opening_balance" value="0" step="0.01" class="form-control">
                    </div>
                </div>
                <div style="margin-top: 25px; text-align: right;">
                    <button type="button" class="btn btn-outline" onclick="closeModal()">Cancel</button>
                    <button type="submit" class="btn btn-accent">Save Customer</button>
                </div>
            </form>
        `;

        const form = document.getElementById('customer-form');
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const formData = new FormData(form);
            const data = Object.fromEntries(formData.entries());
            
            try {
                const res = await fetch('/api/customers', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data)
                });
                if (res.ok) {
                    closeModal();
                    if (isQuickAdd) {
                        await loadInvoiceCustomers();
                        const newCust = await res.json();
                        document.getElementById('invoice-customer-select').value = newCust.id;
                        document.getElementById('invoice-customer-select').dispatchEvent(new Event('change'));
                    } else {
                        loadCustomers();
                    }
                }
            } catch (e) {}
        });

        modal.style.display = 'flex';
    }

    // --- New Invoice Logic ---
    async function initNewInvoice() {
        await loadInvoiceCustomers();
        
        // Auto-increment invoice number
        const res = await fetch('/api/invoices/last-number');
        const data = await res.json();
        let nextNum = companySettings.starting_invoice_number || 1;
        if (data.invoice_number) {
            const lastNum = parseInt(data.invoice_number.replace(/^\D+/g, ''));
            if (!isNaN(lastNum)) nextNum = lastNum + 1;
        }
        document.getElementById('inv-number').value = (companySettings.invoice_prefix || 'INV') + nextNum;
        
        // Default dates
        const today = new Date().toISOString().split('T')[0];
        document.getElementById('inv-date').value = today;
        const due = new Date();
        due.setDate(due.getDate() + (companySettings.default_due_days || 7));
        document.getElementById('inv-due-date').value = due.toISOString().split('T')[0];

        renderInvoiceRows();
    }

    async function loadInvoiceCustomers() {
        const res = await fetch('/api/customers');
        customers = await res.json();
        const select = document.getElementById('invoice-customer-select');
        select.innerHTML = '<option value="">Select a Customer...</option>' + 
            customers.map(c => `<option value="${c.id}">${c.name} (${c.company_name || 'Individual'})</option>`).join('');
        
        select.addEventListener('change', () => {
            const cust = customers.find(c => c.id == select.value);
            if (cust) {
                document.getElementById('inv-cust-name').innerText = cust.name;
                document.getElementById('inv-cust-company').innerText = cust.company_name || '';
                document.getElementById('inv-cust-ntn').innerText = cust.ntn_cnic ? `NTN/CNIC: ${cust.ntn_cnic}` : '';
                document.getElementById('inv-cust-address').innerText = cust.address || '';
                
                const bal = parseFloat(cust.balance);
                const badge = document.getElementById('inv-cust-balance-badge');
                badge.innerText = `Balance: ${Math.abs(bal).toFixed(2)} ${bal >= 0 ? 'DR' : 'CR'}`;
                badge.className = `badge ${bal > 0 ? 'badge-unpaid' : 'badge-paid'}`;
            }
        });
    }

    function renderInvoiceRows() {
        const tbody = document.getElementById('invoice-items-body');
        tbody.innerHTML = '';
        for (let i = 1; i <= 12; i++) {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${i}</td>
                <td><input type="text" class="inv-item-desc" style="width: 100%; border: none; outline: none;"></td>
                <td><input type="number" class="inv-item-qty" style="width: 100%; border: none; outline: none; text-align: center;" value="0"></td>
                <td><input type="number" class="inv-item-rate" style="width: 100%; border: none; outline: none; text-align: right;" value="0"></td>
                <td><input type="number" class="inv-item-disc" style="width: 100%; border: none; outline: none; text-align: right;" value="0"></td>
                <td class="inv-item-sale-value">0.00</td>
                <td class="inv-item-gst">0.00</td>
                <td class="inv-item-total" style="font-weight: 600;">0.00</td>
            `;
            tbody.appendChild(tr);
        }

        // Add event listeners for calculations
        tbody.addEventListener('input', calculateInvoice);
        document.getElementById('inp-payment-received').addEventListener('input', calculateInvoice);
    }

    function calculateInvoice() {
        let subTotal = 0;
        let totalDisc = 0;
        let totalGst = 0;
        const gstRate = parseFloat(companySettings.default_gst_rate || 18) / 100;

        document.querySelectorAll('#invoice-items-body tr').forEach(tr => {
            const qty = parseFloat(tr.querySelector('.inv-item-qty').value) || 0;
            const rate = parseFloat(tr.querySelector('.inv-item-rate').value) || 0;
            const disc = parseFloat(tr.querySelector('.inv-item-disc').value) || 0;

            const saleValue = (qty * rate) - disc;
            const gst = saleValue * gstRate;
            const total = saleValue + gst;

            tr.querySelector('.inv-item-sale-value').innerText = saleValue.toFixed(2);
            tr.querySelector('.inv-item-gst').innerText = gst.toFixed(2);
            tr.querySelector('.inv-item-total').innerText = total.toFixed(2);

            if (saleValue > 0) {
                subTotal += (qty * rate);
                totalDisc += disc;
                totalGst += gst;
            }
        });

        const grandTotal = subTotal - totalDisc + totalGst;
        const payRec = parseFloat(document.getElementById('inp-payment-received').value) || 0;
        const balDue = grandTotal - payRec;

        document.getElementById('txt-sub-total').innerText = subTotal.toFixed(2);
        document.getElementById('txt-total-discount').innerText = totalDisc.toFixed(2);
        document.getElementById('txt-total-gst').innerText = totalGst.toFixed(2);
        document.getElementById('txt-grand-total').innerText = grandTotal.toFixed(2);
        document.getElementById('txt-balance-due').innerText = balDue.toFixed(2);
    }

    document.getElementById('save-invoice-btn').addEventListener('click', () => saveInvoice(false));
    document.getElementById('fbr-invoice-btn').addEventListener('click', () => saveInvoice(true));

    async function saveInvoice(toFBR = false) {
        const custId = document.getElementById('invoice-customer-select').value;
        if (!custId) return alert('Please select a customer');

        const items = [];
        const gstRate = parseFloat(companySettings.default_gst_rate || 18) / 100;
        document.querySelectorAll('#invoice-items-body tr').forEach(tr => {
            const desc = tr.querySelector('.inv-item-desc').value;
            if (!desc) return;
            const qty = parseFloat(tr.querySelector('.inv-item-qty').value) || 0;
            const rate = parseFloat(tr.querySelector('.inv-item-rate').value) || 0;
            const disc = parseFloat(tr.querySelector('.inv-item-disc').value) || 0;
            const sv = (qty * rate) - disc;
            const gst = sv * gstRate;

            items.push({
                description: desc,
                quantity: qty,
                unit_price: rate,
                discount: disc,
                sale_value: sv,
                gst_amount: gst,
                total_with_gst: sv + gst
            });
        });

        if (items.length === 0) return alert('Please add at least one item');

        const invoice = {
            invoice_number: document.getElementById('inv-number').value,
            customer_id: custId,
            invoice_date: document.getElementById('inv-date').value,
            due_date: document.getElementById('inv-due-date').value,
            sub_total: parseFloat(document.getElementById('txt-sub-total').innerText),
            total_discount: parseFloat(document.getElementById('txt-total-discount').innerText),
            total_gst: parseFloat(document.getElementById('txt-total-gst').innerText),
            grand_total: parseFloat(document.getElementById('txt-grand-total').innerText),
            payment_received: parseFloat(document.getElementById('inp-payment-received').value) || 0,
            balance_due: parseFloat(document.getElementById('txt-balance-due').innerText),
            notes: document.getElementById('inv-notes').value
        };

        try {
            const res = await fetch('/api/invoices', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ invoice, items })
            });
            if (res.ok) {
                const savedInv = await res.json();
                if (toFBR) {
                    // Logic to call /api/fbr/submit would go here
                    alert('Invoice saved! FBR submission logic currently in development.');
                } else {
                    alert('Invoice saved successfully!');
                }
                switchView('history-view');
            }
        } catch (e) { alert('Error saving invoice'); }
    }

    // --- Modal Helpers ---
    window.closeModal = function() {
        document.getElementById('global-modal').style.display = 'none';
    };
    document.getElementById('close-modal').addEventListener('click', closeModal);

    // --- Invoice History (Minimal for now) ---
    async function loadInvoiceHistory() {
        const res = await fetch('/api/invoices');
        const invoices = await res.json();
        const tbody = document.createElement('tbody');
        const table = document.querySelector('#history-view').querySelector('table') || document.createElement('table');
        
        document.querySelector('#history-view').innerHTML = `
            <div style="display:flex; justify-content: space-between; align-items:center;">
                <h1>Invoice History</h1>
            </div>
            <div class="table-container">
                <table id="history-table">
                    <thead>
                        <tr>
                            <th>Inv #</th>
                            <th>Date</th>
                            <th>Customer</th>
                            <th>Total</th>
                            <th>Balance</th>
                            <th>FBR</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${invoices.map(inv => `
                            <tr>
                                <td>${inv.invoice_number}</td>
                                <td>${new Date(inv.invoice_date).toLocaleDateString()}</td>
                                <td>${inv.customer_name}</td>
                                <td>${parseFloat(inv.grand_total).toFixed(2)}</td>
                                <td style="color: ${inv.balance_due > 0 ? 'var(--danger-color)' : 'var(--success-color)'}; font-weight:600;">
                                    ${parseFloat(inv.balance_due).toFixed(2)}
                                </td>
                                <td>${inv.fbr_status}</td>
                                <td><button class="btn btn-outline btn-sm">View</button></td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    // --- Global Click Handlers ---
    window.viewInvoice = function(id) {
        // Implement view invoice logic
        console.log('Viewing invoice', id);
    };

    window.viewCustomerStatement = function(id) {
       switchView('ledger-view');
       document.getElementById('ledger-customer-select').value = id;
       loadCustomerLedger(id);
    };

    // --- Settings View Logic ---
    async function loadSettings() {
        try {
            const res = await fetch('/api/settings');
            companySettings = await res.json();
            
            // Populate forms
            fillForm('settings-company-form', companySettings);
            fillForm('settings-invoice-form', companySettings);
            fillForm('settings-fbr-form', companySettings);
            
            updateUIWithSettings();
        } catch (e) {}
    }

    function fillForm(formId, data) {
        const form = document.getElementById(formId);
        if (!form) return;
        for (const [key, value] of Object.entries(data)) {
            const field = form.elements[key];
            if (field) field.value = value || '';
        }
    }

    const saveSettings = async (formId) => {
        const form = document.getElementById(formId);
        const formData = new FormData(form);
        const data = Object.fromEntries(formData.entries());
        try {
            const res = await fetch('/api/settings', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data)
            });
            if (res.ok) {
                alert('Settings updated!');
                loadSettings();
            }
        } catch (e) { alert('Error updating settings'); }
    };

    document.getElementById('settings-company-form').addEventListener('submit', (e) => { e.preventDefault(); saveSettings('settings-company-form'); });
    document.getElementById('settings-invoice-form').addEventListener('submit', (e) => { e.preventDefault(); saveSettings('settings-invoice-form'); });
    document.getElementById('settings-fbr-form').addEventListener('submit', (e) => { e.preventDefault(); saveSettings('settings-fbr-form'); });

    // --- Ledger View Logic ---
    async function initLedger() {
        const res = await fetch('/api/customers');
        const custs = await res.json();
        const select = document.getElementById('ledger-customer-select');
        select.innerHTML = '<option value="">Select Customer...</option>' + 
            custs.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
        
        select.addEventListener('change', () => loadCustomerLedger(select.value));
        
        document.querySelectorAll('.ledger-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                document.querySelectorAll('.ledger-tab').forEach(t => t.className = 'btn btn-outline ledger-tab');
                tab.className = 'btn btn-primary ledger-tab';
                document.querySelectorAll('.ledger-content').forEach(c => c.style.display = 'none');
                document.getElementById(tab.dataset.tab).style.display = 'block';
                if (tab.dataset.tab === 'all-transactions') loadAllTransactions();
            });
        });
    }

    async function loadCustomerLedger(custId) {
        if (!custId) return;
        const res = await fetch(`/api/customers/${custId}/statement`);
        const data = await res.json();
        const tbody = document.querySelector('#customer-ledger-table tbody');
        tbody.innerHTML = data.map(row => `
            <tr>
                <td>${new Date(row.date).toLocaleDateString()}</td>
                <td>${row.description}</td>
                <td>${row.reference_number || '-'}</td>
                <td>${parseFloat(row.debit_amount) > 0 ? parseFloat(row.debit_amount).toFixed(2) : ''}</td>
                <td>${parseFloat(row.credit_amount) > 0 ? parseFloat(row.credit_amount).toFixed(2) : ''}</td>
                <td style="font-weight: 600;">${Math.abs(row.running_balance).toFixed(2)} ${row.running_balance >= 0 ? 'DR' : 'CR'}</td>
            </tr>
        `).join('');
    }

    async function loadAllTransactions() {
        const res = await fetch('/api/ledger');
        const data = await res.json();
        const tbody = document.querySelector('#all-ledger-table tbody');
        tbody.innerHTML = data.map(row => `
            <tr>
                <td>${new Date(row.date).toLocaleDateString()}</td>
                <td>${row.customer_name}</td>
                <td>${row.description}</td>
                <td>${parseFloat(row.debit_amount).toFixed(2)}</td>
                <td>${parseFloat(row.credit_amount).toFixed(2)}</td>
                <td><span class="badge badge-outline">${row.transaction_type}</span></td>
            </tr>
        `).join('');
    }

    // --- FBR Submission Logic ---
    async function submitToFBR(invoiceId) {
        try {
            const res = await fetch('/api/fbr/submit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ invoiceId })
            });
            const result = await res.json();
            if (result.success) {
                alert('FBR Submission Successful! IRN: ' + result.irn);
                loadInvoiceHistory();
            } else {
                alert('FBR Submission Failed: ' + result.error);
            }
        } catch (e) { alert('Error contacting FBR service'); }
    }

});
