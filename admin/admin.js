'use strict';

const ADMIN_TOKEN_KEY = 'agrimitra_admin_token';
let adminData = null;
let adminAutoRefreshTimer = null;
let activeTab = 'overview';
let activeOrderFilter = 'all';

function getAdminToken() {
    return localStorage.getItem(ADMIN_TOKEN_KEY) || '';
}

function escapeHtml(val) {
    return String(val ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

async function adminFetch(url, options = {}) {
    const token = getAdminToken();
    const headers = {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
    };
    const res = await fetch(url, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 || res.status === 403) {
        localStorage.removeItem(ADMIN_TOKEN_KEY);
        showLoginView();
        throw new Error(data.message || 'Session expired');
    }
    return data;
}

function showLoginView() {
    if (adminAutoRefreshTimer) clearInterval(adminAutoRefreshTimer);
    document.getElementById('admin-login-view')?.classList.remove('hidden');
    document.getElementById('admin-dashboard-view')?.classList.add('hidden');
}

function showDashboardView() {
    document.getElementById('admin-login-view')?.classList.add('hidden');
    document.getElementById('admin-dashboard-view')?.classList.remove('hidden');
    loadAdminOverview();
    if (adminAutoRefreshTimer) clearInterval(adminAutoRefreshTimer);
    adminAutoRefreshTimer = setInterval(loadAdminOverview, 10000);
}

window.switchAdminTab = function (tab) {
    activeTab = tab;
    document.querySelectorAll('.admin-tab-btn').forEach(btn => {
        const isSel = btn.getAttribute('data-tab') === tab;
        btn.className = isSel
            ? 'admin-tab-btn px-4 py-2 rounded-full text-xs font-bold bg-[#103d2a] text-white whitespace-nowrap'
            : 'admin-tab-btn px-4 py-2 rounded-full text-xs font-bold bg-white border border-[#dfe6dc] text-[#546358] whitespace-nowrap';
    });
    document.querySelectorAll('.admin-tab-panel').forEach(panel => {
        panel.classList.toggle('hidden', panel.id !== `tab-${tab}`);
    });
};

async function loadAdminOverview() {
    try {
        const res = await adminFetch('/api/admin/overview');
        if (!res || !res.success) return;
        adminData = res;
        renderAdminDashboard();
    } catch (err) {
        console.warn('[Admin]', err.message);
    }
}

function renderAdminDashboard() {
    if (!adminData) return;
    const s = adminData.stats || {};
    document.getElementById('stat-farmers').textContent = s.totalFarmers ?? 0;
    document.getElementById('stat-buyers').textContent = s.totalBuyers ?? 0;
    document.getElementById('stat-pending').textContent = (s.pendingBuyerApprovals ?? 0) + (s.pendingFarmerApprovals ?? 0);
    document.getElementById('stat-orders').textContent = s.totalOrders ?? 0;
    document.getElementById('stat-revenue').textContent = `₹${Number(s.totalOrderRevenue || 0).toLocaleString('en-IN')}`;
    document.getElementById('stat-deals').textContent = s.totalMandiDeals ?? 0;

    const syncEl = document.getElementById('admin-sync-label');
    if (syncEl) {
        syncEl.textContent = `${adminData.dbConnected ? 'MongoDB Connected' : 'DB Offline'} • Updated ${new Date().toLocaleTimeString()}`;
    }

    renderOverviewCards();
    renderFarmersTable();
    renderBuyerApprovals();
    renderBuyersTable();
    renderOrdersTable();
    renderProductsTable();
    renderDealsTable();
}

function renderOverviewCards() {
    const pendingEl = document.getElementById('overview-pending-list');
    const ordersEl = document.getElementById('overview-orders-list');
    const pending = adminData.pendingBuyers || [];
    const orders = adminData.orders || [];

    if (pendingEl) {
        pendingEl.innerHTML = pending.length === 0
            ? '<p class="text-[#546358] py-4 text-center">No pending buyer approval requests.</p>'
            : pending.slice(0, 4).map(b => `
                <div class="p-3 rounded-2xl bg-[#f7f6f0] border border-[#dfe6dc] flex items-center justify-between gap-2">
                    <div>
                        <span class="font-bold text-[#103d2a] block">${escapeHtml(b.businessName)} (${escapeHtml(b.category)})</span>
                        <span class="text-[#546358]">${escapeHtml(b.mobile)} • ${escapeHtml(b.location || b.state)}</span>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                        <button type="button" onclick="handleBuyerDecision('${b._id}', 'APPROVE')" class="px-2.5 py-1 rounded-full bg-[#10a36a] text-white font-bold">Approve</button>
                        <button type="button" onclick="handleBuyerDecision('${b._id}', 'REJECT')" class="px-2.5 py-1 rounded-full bg-[#ffdad6] text-[#ba1a1a] font-bold">Reject</button>
                    </div>
                </div>
            `).join('');
    }

    if (ordersEl) {
        ordersEl.innerHTML = orders.length === 0
            ? '<p class="text-[#546358] py-4 text-center">No marketplace orders placed yet.</p>'
            : orders.slice(0, 4).map(o => `
                <div class="p-3 rounded-2xl bg-[#f7f6f0] border border-[#dfe6dc] flex items-center justify-between gap-2">
                    <div>
                        <span class="font-bold text-[#103d2a] block">${escapeHtml(o.orderNumber)} • ${escapeHtml(o.shippingAddress?.customerName || o.userId)}</span>
                        <span class="text-[#546358]">${(o.items || []).length} item(s) • ₹${Number(o.totalAmount || 0).toLocaleString('en-IN')} (${escapeHtml(o.paymentMethod)})</span>
                    </div>
                    <span class="px-2.5 py-1 rounded-full bg-[#dcf4e6] text-[#0b6b43] font-bold shrink-0">${escapeHtml(o.status || o.orderStatus || 'Order Placed')}</span>
                </div>
            `).join('');
    }
}

function renderFarmersTable() {
    const tbody = document.getElementById('farmers-table-body');
    if (!tbody || !adminData) return;
    const q = (document.getElementById('farmer-search-input')?.value || '').toLowerCase().trim();
    const list = (adminData.farmers || []).filter(f => {
        if (!q) return true;
        const txt = `${f.name} ${f.phone} ${f.area} ${f.location} ${f.pincode} ${(f.crops || []).join(' ')} ${f.primaryCrop}`.toLowerCase();
        return txt.includes(q);
    });

    tbody.innerHTML = list.length === 0
        ? '<tr><td colspan="7" class="py-6 text-center text-[#546358]">No farmers found.</td></tr>'
        : list.map(f => {
            const isActive = f.isActive !== false;
            const approval = f.approvalStatus || (f.onboardingCompleted ? 'APPROVED' : 'PENDING');
            const statusBadge = !isActive
                ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#ffdad6] text-[#ba1a1a]">Deactivated</span>'
                : approval === 'REJECTED'
                    ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#ffdad6] text-[#ba1a1a]">Rejected</span>'
                    : approval === 'PENDING' && f.onboardingCompleted
                        ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#fff2d6] text-[#b86e00]">Pending Approval</span>'
                        : f.onboardingCompleted
                            ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#dcf4e6] text-[#0b6b43]">Active</span>'
                            : '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#fff2d6] text-[#b86e00]">Onboarding</span>';
            const approveInlineBtn = approval === 'PENDING' && f.onboardingCompleted
                ? `<button type="button" onclick="handleFarmerDecision('${f._id}', 'APPROVE')" class="px-3 py-1 rounded-full bg-[#10a36a] text-white font-bold hover:opacity-90">Approve</button>`
                : '';
            const actionBtn = isActive
                ? `<button type="button" onclick="handleFarmerStatus('${f._id}', false)" class="px-3 py-1 rounded-full bg-[#ffdad6] text-[#ba1a1a] font-bold hover:opacity-90">Deactivate</button>`
                : `<button type="button" onclick="handleFarmerStatus('${f._id}', true)" class="px-3 py-1 rounded-full bg-[#10a36a] text-white font-bold hover:opacity-90">Activate</button>`;
            const photoSrc = f.photoUrl || f.profilePhoto || f.avatar || '';
            const avatarHtml = photoSrc
                ? `<img src="${escapeHtml(photoSrc)}" alt="${escapeHtml(f.name || 'Farmer')}" class="w-9 h-9 rounded-full object-cover border border-[#10a36a]/40 shrink-0" />`
                : `<div class="w-9 h-9 rounded-full bg-[#dcf4e6] text-[#0b6b43] font-extrabold flex items-center justify-center shrink-0">${escapeHtml((f.name || 'F').trim().charAt(0).toUpperCase())}</div>`;
            return `
            <tr class="hover:bg-[#f7f6f0]">
                <td class="py-3 pr-3">
                    <button type="button" onclick="openFarmerProfileModal('${f._id}')" class="flex items-center gap-2.5 text-left group">
                        ${avatarHtml}
                        <div>
                            <span class="font-bold text-[#103d2a] group-hover:underline block">${escapeHtml(f.name || 'Unnamed Farmer')}</span>
                            <span class="block text-[10px] text-[#546358] font-normal">Lang: ${escapeHtml((f.language || 'en').toUpperCase())} • Click to view</span>
                        </div>
                    </button>
                </td>
                <td class="py-3 px-3 font-semibold">${escapeHtml(f.phone)}</td>
                <td class="py-3 px-3">${escapeHtml(f.location || f.area || '--')}<span class="block text-[10px] text-[#546358]">PIN: ${escapeHtml(f.pincode || '--')}</span></td>
                <td class="py-3 px-3">${escapeHtml(f.landSize || 1)} Acres<span class="block text-[10px] text-[#546358]">${escapeHtml(f.soilType || '--')}</span></td>
                <td class="py-3 px-3">${escapeHtml((f.crops && f.crops.length ? f.crops.join(', ') : f.primaryCrop) || '--')}<span class="block text-[10px] text-[#546358]">${escapeHtml(f.cropStage || '--')}</span></td>
                <td class="py-3 px-3">${statusBadge}</td>
                <td class="py-3 pl-3 text-right">
                    <div class="inline-flex items-center gap-1.5 justify-end">
                        ${approveInlineBtn}
                        ${actionBtn}
                        <button type="button" onclick="handleDeleteFarmer('${f._id}', '${escapeHtml(f.name || f.phone)}')" class="px-3 py-1 rounded-full bg-[#ba1a1a] text-white font-bold hover:opacity-90">Delete</button>
                    </div>
                </td>
            </tr>
        `;
        }).join('');
}

window.openFarmerProfileModal = function (farmerId) {
    const f = (adminData?.farmers || []).find(item => String(item._id) === String(farmerId));
    if (!f) return;
    const modal = document.getElementById('admin-farmer-modal');
    const body = document.getElementById('modal-farmer-body');
    const isActive = f.isActive !== false;
    const farmerPhoneDigits = String(f.phone || '').replace(/\D/g, '').slice(-10);

    const farmerOrders = (adminData?.orders || []).filter(o => {
        const oPhone = String(o.shippingAddress?.mobile || o.userId || '').replace(/\D/g, '').slice(-10);
        return farmerPhoneDigits && oPhone === farmerPhoneDigits;
    });
    const totalSpent = farmerOrders.reduce((s, o) => s + (Number(o.totalAmount) || 0), 0);

    const photoSrc = f.photoUrl || f.profilePhoto || f.avatar || '';
    const avatarLg = photoSrc
        ? `<img src="${escapeHtml(photoSrc)}" alt="${escapeHtml(f.name || 'Farmer')}" class="w-20 h-20 rounded-2xl object-cover border-2 border-[#10a36a]/40 shadow-sm shrink-0" />`
        : `<div class="w-20 h-20 rounded-2xl bg-[#dcf4e6] text-[#0b6b43] text-2xl font-extrabold flex items-center justify-center shrink-0">${escapeHtml((f.name || 'F').trim().charAt(0).toUpperCase())}</div>`;

    if (body) {
        body.innerHTML = `
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-[#f7f6f0] border border-[#dfe6dc]">
                <div class="flex items-center gap-4">
                    ${avatarLg}
                    <div class="space-y-1">
                        <div class="flex items-center gap-2 flex-wrap">
                            <h4 class="text-lg font-extrabold text-[#103d2a]">${escapeHtml(f.name || 'Unnamed Farmer')}</h4>
                            <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold ${!isActive ? 'bg-[#ffdad6] text-[#ba1a1a]' : f.onboardingCompleted ? 'bg-[#dcf4e6] text-[#0b6b43]' : 'bg-[#fff2d6] text-[#b86e00]'}">
                                ${!isActive ? 'Deactivated' : f.onboardingCompleted ? 'Active' : 'Onboarding'}
                            </span>
                        </div>
                        <p class="text-[#546358] font-semibold">Mobile: ${escapeHtml(f.phone)} • Language: ${escapeHtml((f.language || 'en').toUpperCase())}${f.age ? ` • Age: ${escapeHtml(f.age)} yrs` : ''}</p>
                        ${!isActive && f.deactivatedReason ? `<p class="text-[#ba1a1a] font-bold">Reason: ${escapeHtml(f.deactivatedReason)}</p>` : ''}
                    </div>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                    <button type="button" onclick="closeFarmerModal(); handleFarmerStatus('${f._id}', ${!isActive});" class="px-4 py-2 rounded-full font-bold ${isActive ? 'bg-[#ffdad6] text-[#ba1a1a]' : 'bg-[#10a36a] text-white'}">
                        ${isActive ? 'Deactivate Account' : 'Activate Account'}
                    </button>
                    <button type="button" onclick="closeFarmerModal(); handleDeleteFarmer('${f._id}', '${escapeHtml(f.name || f.phone)}');" class="px-4 py-2 rounded-full font-bold bg-[#ba1a1a] text-white">
                        Delete
                    </button>
                </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div class="p-4 rounded-2xl bg-[#f7f6f0] border border-[#dfe6dc] space-y-1.5">
                    <span class="text-[10px] font-bold uppercase text-[#10a36a]">Location &amp; Address</span>
                    <p><strong>Village / Area:</strong> ${escapeHtml(f.location || f.area || '--')}</p>
                    <p><strong>Pincode:</strong> ${escapeHtml(f.pincode || '--')}</p>
                </div>
                <div class="p-4 rounded-2xl bg-[#f7f6f0] border border-[#dfe6dc] space-y-1.5">
                    <span class="text-[10px] font-bold uppercase text-[#10a36a]">Farm &amp; Crop Profile</span>
                    <p><strong>Land Size:</strong> ${escapeHtml(f.landSize || 1)} Acres</p>
                    <p><strong>Soil Type:</strong> ${escapeHtml(f.soilType || '--')}</p>
                    <p><strong>Grown Crops:</strong> ${escapeHtml((f.crops && f.crops.length ? f.crops.join(', ') : f.primaryCrop) || '--')}</p>
                    <p><strong>Current Stage:</strong> ${escapeHtml(f.cropStage || '--')}</p>
                </div>
            </div>

            <div class="p-4 rounded-2xl bg-[#f7f6f0] border border-[#dfe6dc] space-y-2">
                <div class="flex items-center justify-between">
                    <span class="text-[10px] font-bold uppercase text-[#10a36a]">Account &amp; Marketplace Activity</span>
                    <span class="font-bold text-[#103d2a]">${farmerOrders.length} Order(s) • ₹${totalSpent.toLocaleString('en-IN')} Spent</span>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-[#546358]">
                    <div><strong>Registered:</strong> ${f.createdAt ? new Date(f.createdAt).toLocaleString('en-IN') : '--'}</div>
                    <div><strong>Last Login:</strong> ${f.lastLogin ? new Date(f.lastLogin).toLocaleString('en-IN') : '--'}</div>
                </div>
                ${farmerOrders.length > 0 ? `
                    <div class="pt-2 border-t border-[#dfe6dc] space-y-1">
                        ${farmerOrders.slice(0, 5).map(o => `<div class="flex justify-between"><span>${escapeHtml(o.orderNumber)} (${(o.items || []).length} items)</span><span class="font-bold text-[#103d2a]">₹${Number(o.totalAmount || 0).toLocaleString('en-IN')} • ${escapeHtml(o.status || 'Order Placed')}</span></div>`).join('')}
                    </div>
                ` : ''}
            </div>
        `;
    }
    modal?.classList.remove('hidden');
};

window.closeFarmerModal = function () {
    document.getElementById('admin-farmer-modal')?.classList.add('hidden');
};

window.handleDeleteFarmer = async function (farmerId, label) {
    if (!confirm(`Permanently delete farmer "${label}" from the database? This cannot be undone.`)) return;
    try {
        const res = await adminFetch(`/api/admin/farmers/${farmerId}`, { method: 'DELETE' });
        if (res && res.success) {
            await loadAdminOverview();
        } else {
            alert(res.message || 'Failed to delete farmer');
        }
    } catch (err) {
        alert(err.message);
    }
};

window.handleFarmerStatus = async function (farmerId, isActive) {
    let reason = '';
    if (!isActive) {
        reason = prompt('Reason for deactivating farmer account (optional):', 'Deactivated by Admin') || 'Deactivated by Admin';
    }
    try {
        const res = await adminFetch(`/api/admin/farmers/${farmerId}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ isActive, reason })
        });
        if (res && res.success) {
            await loadAdminOverview();
        } else {
            alert(res.message || 'Failed to update farmer account status');
        }
    } catch (err) {
        alert(err.message);
    }
};

function renderBuyerApprovals() {
    const farmerContainer = document.getElementById('farmer-approvals-list');
    if (farmerContainer && adminData) {
        const pendingFarmers = adminData.pendingFarmers || [];
        farmerContainer.innerHTML = pendingFarmers.length === 0
            ? '<p class="col-span-full py-6 text-center text-xs text-[#546358]">All farmer registrations have been reviewed.</p>'
            : pendingFarmers.map(f => `
                <div class="rounded-2xl p-4 bg-[#f7f6f0] border border-[#dfe6dc] space-y-3 text-xs">
                    <div class="flex items-start justify-between gap-2">
                        <div>
                            <span class="text-[10px] font-bold uppercase tracking-wider text-[#10a36a]">${escapeHtml(f.phone)}</span>
                            <h3 class="text-sm font-extrabold text-[#103d2a]">${escapeHtml(f.name || 'Farmer')}</h3>
                        </div>
                        <span class="px-2.5 py-0.5 rounded-full bg-[#fff2d6] text-[#b86e00] font-bold">Pending</span>
                    </div>
                    <div class="grid grid-cols-2 gap-2 text-[11px] text-[#546358]">
                        <div><strong>Location:</strong> ${escapeHtml(f.location || f.area || '--')}</div>
                        <div><strong>Pincode:</strong> ${escapeHtml(f.pincode || '--')}</div>
                        <div><strong>Land:</strong> ${escapeHtml(f.landSize || 1)} Acres (${escapeHtml(f.soilType || '--')})</div>
                        <div><strong>Crops:</strong> ${escapeHtml((f.crops && f.crops.length ? f.crops.join(', ') : f.primaryCrop) || '--')}</div>
                    </div>
                    <div class="flex items-center gap-2 pt-1">
                        <button type="button" onclick="handleFarmerDecision('${f._id}', 'APPROVE')" class="flex-1 py-2 rounded-full bg-[#10a36a] hover:bg-[#0b6b43] text-white font-bold">Approve Farmer</button>
                        <button type="button" onclick="handleFarmerDecision('${f._id}', 'REJECT')" class="flex-1 py-2 rounded-full bg-[#ffdad6] hover:opacity-90 text-[#ba1a1a] font-bold">Reject</button>
                    </div>
                </div>
            `).join('');
    }

    const container = document.getElementById('approvals-list');
    if (!container || !adminData) return;
    const pending = adminData.pendingBuyers || [];
    container.innerHTML = pending.length === 0
        ? '<p class="col-span-full py-8 text-center text-xs text-[#546358]">All buyer registrations have been reviewed.</p>'
        : pending.map(b => `
            <div class="rounded-2xl p-4 bg-[#f7f6f0] border border-[#dfe6dc] space-y-3 text-xs">
                <div class="flex items-start justify-between gap-2">
                    <div>
                        <span class="text-[10px] font-bold uppercase tracking-wider text-[#10a36a]">${escapeHtml(b.buyerCode)} • ${escapeHtml(b.category)}</span>
                        <h3 class="text-sm font-extrabold text-[#103d2a]">${escapeHtml(b.businessName)}</h3>
                    </div>
                    <span class="px-2.5 py-0.5 rounded-full bg-[#fff2d6] text-[#b86e00] font-bold">${escapeHtml(b.verificationStatus)}</span>
                </div>
                <div class="grid grid-cols-2 gap-2 text-[11px] text-[#546358]">
                    <div><strong>Mobile:</strong> ${escapeHtml(b.mobile)}</div>
                    <div><strong>Email:</strong> ${escapeHtml(b.email)}</div>
                    <div><strong>Location:</strong> ${escapeHtml(b.location || b.district || b.state)}</div>
                    <div><strong>Crops:</strong> ${escapeHtml((b.requiredCrops || []).join(', ') || 'All')}</div>
                </div>
                <div class="flex items-center gap-2 pt-1">
                    <button type="button" onclick="handleBuyerDecision('${b._id}', 'APPROVE')" class="flex-1 py-2 rounded-full bg-[#10a36a] hover:bg-[#0b6b43] text-white font-bold">Approve Buyer</button>
                    <button type="button" onclick="handleBuyerDecision('${b._id}', 'REJECT')" class="flex-1 py-2 rounded-full bg-[#ffdad6] hover:opacity-90 text-[#ba1a1a] font-bold">Reject</button>
                </div>
            </div>
        `).join('');
}

function renderBuyersTable() {
    const tbody = document.getElementById('buyers-table-body');
    if (!tbody || !adminData) return;
    const q = (document.getElementById('buyer-search-input')?.value || '').toLowerCase().trim();
    const list = (adminData.buyers || []).filter(b => {
        if (!q) return true;
        return `${b.businessName} ${b.buyerCode} ${b.mobile} ${b.email} ${b.state} ${b.location}`.toLowerCase().includes(q);
    });

    tbody.innerHTML = list.length === 0
        ? '<tr><td colspan="7" class="py-6 text-center text-[#546358]">No buyers found.</td></tr>'
        : list.map(b => {
            const isBuyerActive = b.isActive !== false && b.accountStatus !== 'SUSPENDED';
            const accBadge = isBuyerActive
                ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${b.accountStatus === 'ACTIVE' ? 'bg-[#dcf4e6] text-[#0b6b43]' : 'bg-[#fff2d6] text-[#b86e00]'}">${escapeHtml(b.accountStatus)}</span>`
                : '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#ffdad6] text-[#ba1a1a]">SUSPENDED</span>';
            const actionBtn = isBuyerActive
                ? `<button type="button" onclick="handleBuyerStatus('${b._id}', false)" class="px-3 py-1 rounded-full bg-[#ffdad6] text-[#ba1a1a] font-bold hover:opacity-90">Deactivate</button>`
                : `<button type="button" onclick="handleBuyerStatus('${b._id}', true)" class="px-3 py-1 rounded-full bg-[#10a36a] text-white font-bold hover:opacity-90">Activate</button>`;
            return `
            <tr class="hover:bg-[#f7f6f0]">
                <td class="py-3 pr-3 font-bold text-[#103d2a]">${escapeHtml(b.businessName)}<span class="block text-[10px] text-[#546358] font-normal">${escapeHtml(b.buyerCode)} (@${escapeHtml(b.username)})</span></td>
                <td class="py-3 px-3">${escapeHtml(b.category)}</td>
                <td class="py-3 px-3">${escapeHtml(b.mobile)}<span class="block text-[10px] text-[#546358]">${escapeHtml(b.email)}</span></td>
                <td class="py-3 px-3">${escapeHtml(b.location || b.state)}</td>
                <td class="py-3 px-3"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${b.verificationStatus === 'Verified' ? 'bg-[#dcf4e6] text-[#0b6b43]' : b.verificationStatus === 'Rejected' ? 'bg-[#ffdad6] text-[#ba1a1a]' : 'bg-[#fff2d6] text-[#b86e00]'}">${escapeHtml(b.verificationStatus)}</span></td>
                <td class="py-3 px-3">${accBadge}</td>
                <td class="py-3 pl-3 text-right">
                    <div class="inline-flex items-center gap-1.5 justify-end">
                        ${actionBtn}
                        <button type="button" onclick="handleDeleteBuyer('${b._id}', '${escapeHtml(b.businessName || b.username)}')" class="px-3 py-1 rounded-full bg-[#ba1a1a] text-white font-bold hover:opacity-90">Delete</button>
                    </div>
                </td>
            </tr>
        `;
        }).join('');
}

window.handleDeleteBuyer = async function (buyerId, label) {
    if (!confirm(`Permanently delete buyer "${label}" from the database? This cannot be undone.`)) return;
    try {
        const res = await adminFetch(`/api/admin/buyers/${buyerId}`, { method: 'DELETE' });
        if (res && res.success) {
            await loadAdminOverview();
        } else {
            alert(res.message || 'Failed to delete buyer');
        }
    } catch (err) {
        alert(err.message);
    }
};

window.handleBuyerStatus = async function (buyerId, isActive) {
    let reason = '';
    if (!isActive) {
        reason = prompt('Reason for deactivating buyer account (optional):', 'Deactivated by Admin') || 'Deactivated by Admin';
    }
    try {
        const res = await adminFetch(`/api/admin/buyers/${buyerId}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ isActive, reason })
        });
        if (res && res.success) {
            await loadAdminOverview();
        } else {
            alert(res.message || 'Failed to update buyer account status');
        }
    } catch (err) {
        alert(err.message);
    }
};

function renderOrdersTable() {
    const tbody = document.getElementById('orders-table-body');
    if (!tbody || !adminData) return;
    const q = (document.getElementById('order-search-input')?.value || '').toLowerCase().trim();
    const stages = adminData.orderStages || ['Order Placed', 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'];
    const list = (adminData.orders || []).filter(o => {
        const curStatus = o.status || o.orderStatus || 'Order Placed';
        if (activeOrderFilter !== 'all' && curStatus !== activeOrderFilter) return false;
        if (!q) return true;
        const itemsTxt = (o.items || []).map(i => i.name).join(' ');
        return `${o.orderNumber} ${o.shippingAddress?.customerName} ${o.shippingAddress?.mobile} ${itemsTxt}`.toLowerCase().includes(q);
    });

    tbody.innerHTML = list.length === 0
        ? '<tr><td colspan="6" class="py-6 text-center text-[#546358]">No marketplace orders match your filter.</td></tr>'
        : list.map(o => {
            const curStatus = o.status || o.orderStatus || 'Order Placed';
            const itemsSummary = (o.items || []).map(i => `${escapeHtml(i.name)} × ${i.quantity}`).join('<br>');
            const dateStr = o.createdAt ? new Date(o.createdAt).toLocaleString('en-IN') : '--';
            return `
                <tr class="hover:bg-[#f7f6f0]">
                    <td class="py-3 pr-3 font-bold text-[#103d2a]">${escapeHtml(o.orderNumber)}<span class="block text-[10px] text-[#546358] font-normal">${escapeHtml(dateStr)}</span></td>
                    <td class="py-3 px-3">${escapeHtml(o.shippingAddress?.customerName || 'Farmer')}<span class="block text-[10px] text-[#546358]">${escapeHtml(o.shippingAddress?.mobile || o.userId)} • ${escapeHtml(o.shippingAddress?.district || '')}</span></td>
                    <td class="py-3 px-3">${itemsSummary || '--'}</td>
                    <td class="py-3 px-3 font-bold text-[#103d2a]">₹${Number(o.totalAmount || 0).toLocaleString('en-IN')}<span class="block text-[10px] text-[#546358] font-normal">${escapeHtml(o.paymentMethod)} (${escapeHtml(o.paymentStatus)})</span></td>
                    <td class="py-3 px-3">
                        <select onchange="handleOrderStatusChange('${escapeHtml(o.orderNumber)}', this.value)" class="px-2.5 py-1.5 rounded-lg bg-[#f7f6f0] border border-[#c0c9bf] font-bold text-[#103d2a] outline-none">
                            ${stages.map(st => `<option value="${escapeHtml(st)}" ${curStatus === st ? 'selected' : ''}>${escapeHtml(st)}</option>`).join('')}
                        </select>
                    </td>
                    <td class="py-3 pl-3 text-right">
                        <button type="button" onclick="openOrderModal('${escapeHtml(o.orderNumber)}')" class="px-3 py-1.5 rounded-full bg-[#dcf4e6] text-[#0b6b43] font-bold hover:opacity-90">Manage</button>
                    </td>
                </tr>
            `;
        }).join('');
}

window.openOrderModal = function (orderNumber) {
    const order = (adminData?.orders || []).find(o => o.orderNumber === orderNumber);
    if (!order) return;
    const modal = document.getElementById('admin-order-modal');
    const title = document.getElementById('modal-order-title');
    const dateEl = document.getElementById('modal-order-date');
    const body = document.getElementById('modal-order-body');
    const stages = adminData.orderStages || ['Order Placed', 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'];
    const addr = order.shippingAddress || {};

    if (title) title.textContent = `Order ${order.orderNumber}`;
    if (dateEl) dateEl.textContent = order.createdAt ? `Placed on ${new Date(order.createdAt).toLocaleString('en-IN')}` : '';
    if (body) {
        body.innerHTML = `
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div class="p-3.5 rounded-2xl bg-[#f7f6f0] border border-[#dfe6dc] space-y-1">
                    <span class="font-bold text-[#10a36a] uppercase text-[10px]">Shipping Address</span>
                    <p class="font-extrabold text-[#103d2a]">${escapeHtml(addr.customerName || 'Farmer')}</p>
                    <p class="text-[#546358]">Mobile: ${escapeHtml(addr.mobile || order.userId)}</p>
                    <p class="text-[#546358]">${escapeHtml(addr.fullAddress || '')}, ${escapeHtml(addr.village || '')}, ${escapeHtml(addr.district || '')}, ${escapeHtml(addr.state || '')} - ${escapeHtml(addr.pinCode || '')}</p>
                </div>
                <div class="p-3.5 rounded-2xl bg-[#f7f6f0] border border-[#dfe6dc] space-y-1">
                    <span class="font-bold text-[#10a36a] uppercase text-[10px]">Payment Summary</span>
                    <p>Method: <strong>${escapeHtml(order.paymentMethod)}</strong></p>
                    <p>Subtotal: ₹${Number(order.subtotal || 0).toLocaleString('en-IN')} • Delivery: ₹${Number(order.deliveryCharge || 0).toLocaleString('en-IN')}</p>
                    <p class="text-sm font-extrabold text-[#103d2a]">Total: ₹${Number(order.totalAmount || 0).toLocaleString('en-IN')}</p>
                </div>
            </div>

            <div class="border border-[#dfe6dc] rounded-2xl overflow-hidden">
                <table class="w-full text-left">
                    <thead class="bg-[#f7f6f0] text-[#546358]">
                        <tr><th class="p-2.5">Item</th><th class="p-2.5">Qty</th><th class="p-2.5">Unit Price</th><th class="p-2.5 text-right">Total</th></tr>
                    </thead>
                    <tbody class="divide-y divide-[#eef2ec]">
                        ${(order.items || []).map(i => `
                            <tr>
                                <td class="p-2.5 font-bold text-[#103d2a]">${escapeHtml(i.name)} <span class="text-[10px] text-[#546358] font-normal">(${escapeHtml(i.packageSize || i.brand || '')})</span></td>
                                <td class="p-2.5">${i.quantity}</td>
                                <td class="p-2.5">₹${Number(i.unitPrice || 0).toLocaleString('en-IN')}</td>
                                <td class="p-2.5 text-right font-bold">₹${Number(i.lineTotal || 0).toLocaleString('en-IN')}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>

            <div class="p-4 rounded-2xl bg-[#dcf4e6]/40 border border-[#10a36a]/30 space-y-3">
                <span class="font-bold text-[#103d2a] block">Update Fulfillment &amp; Payment</span>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label class="text-[11px] font-bold text-[#546358] block mb-1">Order Status</label>
                        <select id="modal-order-status" class="w-full px-3 py-2 rounded-xl bg-white border border-[#c0c9bf] font-bold text-[#103d2a]">
                            ${stages.map(st => `<option value="${escapeHtml(st)}" ${(order.status || order.orderStatus) === st ? 'selected' : ''}>${escapeHtml(st)}</option>`).join('')}
                        </select>
                    </div>
                    <div>
                        <label class="text-[11px] font-bold text-[#546358] block mb-1">Payment Status</label>
                        <select id="modal-payment-status" class="w-full px-3 py-2 rounded-xl bg-white border border-[#c0c9bf] font-bold text-[#103d2a]">
                            ${['PENDING', 'PAID', 'FAILED', 'REFUNDED'].map(ps => `<option value="${ps}" ${String(order.paymentStatus || '').toUpperCase() === ps ? 'selected' : ''}>${ps}</option>`).join('')}
                        </select>
                    </div>
                </div>
                <input id="modal-order-note" type="text" placeholder="Optional tracking note (e.g. Dispatched via BlueDart)..." class="w-full px-3 py-2 rounded-xl bg-white border border-[#c0c9bf]" />
                <div class="flex items-center justify-between gap-2 pt-1">
                    <button type="button" onclick="window.print()" class="px-4 py-2 rounded-full bg-white border border-[#dfe6dc] font-bold text-[#103d2a]">Print Invoice</button>
                    <button type="button" onclick="saveOrderModalUpdate('${escapeHtml(order.orderNumber)}')" class="px-5 py-2 rounded-full bg-[#103d2a] text-white font-bold">Save Order Update</button>
                </div>
            </div>
        `;
    }
    if (modal) modal.classList.remove('hidden');
};

window.closeOrderModal = function () {
    document.getElementById('admin-order-modal')?.classList.add('hidden');
};

window.saveOrderModalUpdate = async function (orderNumber) {
    const orderStatus = document.getElementById('modal-order-status')?.value;
    const paymentStatus = document.getElementById('modal-payment-status')?.value;
    const note = document.getElementById('modal-order-note')?.value;
    try {
        const res = await adminFetch(`/api/admin/orders/${encodeURIComponent(orderNumber)}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ orderStatus, paymentStatus, note })
        });
        if (res && res.success) {
            closeOrderModal();
            await loadAdminOverview();
        } else {
            alert(res.message || 'Failed to update order');
        }
    } catch (err) {
        alert(err.message);
    }
};

function renderProductsTable() {
    const tbody = document.getElementById('products-table-body');
    if (!tbody || !adminData) return;
    const q = (document.getElementById('product-search-input')?.value || '').toLowerCase().trim();
    const list = (adminData.products || []).filter(p => {
        if (!q) return true;
        return `${p.name} ${p.sku} ${p.brand} ${p.category}`.toLowerCase().includes(q);
    });

    tbody.innerHTML = list.length === 0
        ? '<tr><td colspan="5" class="py-6 text-center text-[#546358]">No products found.</td></tr>'
        : list.map(p => `
            <tr class="hover:bg-[#f7f6f0]">
                <td class="py-3 pr-3 font-bold text-[#103d2a]">${escapeHtml(p.name)}<span class="block text-[10px] text-[#546358] font-normal">SKU: ${escapeHtml(p.sku)} • ${escapeHtml(p.packageSize)}</span></td>
                <td class="py-3 px-3">${escapeHtml(p.category)}<span class="block text-[10px] text-[#546358]">${escapeHtml(p.brand)}</span></td>
                <td class="py-3 px-3">
                    <input type="number" min="1" value="${p.price}" onchange="quickUpdateProduct('${p._id}', { price: Number(this.value) })" class="w-20 px-2 py-1 rounded-lg bg-[#f7f6f0] border border-[#c0c9bf] font-bold text-[#103d2a]" />
                </td>
                <td class="py-3 px-3">
                    <input type="number" min="0" value="${p.stock}" onchange="quickUpdateProduct('${p._id}', { stock: Number(this.value) })" class="w-16 px-2 py-1 rounded-lg bg-[#f7f6f0] border border-[#c0c9bf] font-bold ${p.stock > 0 ? 'text-[#0b6b43]' : 'text-[#ba1a1a]'}" />
                </td>
                <td class="py-3 pl-3 text-right">
                    <button type="button" onclick="handleDeleteProduct('${p._id}', '${escapeHtml(p.name)}')" class="px-3 py-1 rounded-full bg-[#ffdad6] text-[#ba1a1a] font-bold">Delete</button>
                </td>
            </tr>
        `).join('');
}

window.quickUpdateProduct = async function (id, payload) {
    try {
        await adminFetch(`/api/admin/products/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        await loadAdminOverview();
    } catch (err) {
        alert(err.message);
    }
};

window.handleDeleteProduct = async function (id, name) {
    if (!confirm(`Delete "${name}" from AgriMarketplace?`)) return;
    try {
        await adminFetch(`/api/admin/products/${id}`, { method: 'DELETE' });
        await loadAdminOverview();
    } catch (err) {
        alert(err.message);
    }
};

window.closeProductModal = function () {
    document.getElementById('admin-product-modal')?.classList.add('hidden');
};

function renderDealsTable() {
    const openTbody = document.getElementById('open-crops-table-body');
    const tbody = document.getElementById('deals-table-body');
    if (!adminData) return;

    const crops = adminData.crops || [];
    const negotiations = adminData.negotiations || [];

    if (openTbody) {
        openTbody.innerHTML = crops.length === 0
            ? '<tr><td colspan="5" class="py-6 text-center text-[#546358]">No open crop listings found.</td></tr>'
            : crops.map(c => {
                const farmer = c.farmerId || {};
                const linkedNeg = negotiations.find(n => String(n.cropId) === String(c._id));
                const participants = linkedNeg?.participants || [];
                const buyerBadges = participants.length > 0
                    ? participants.map(p => {
                        const quote = Number(p.currentOfferPerQtl) > 0 ? ` • ₹${Number(p.currentOfferPerQtl).toLocaleString('en-IN')}/qtl` : ' • Awaiting quote';
                        return `<div class="mb-1"><span class="font-bold text-[#103d2a]">${escapeHtml(p.buyerName || 'Buyer')}</span><span class="text-[10px] text-[#546358]"> (${escapeHtml(p.status || 'Active')}${quote})</span></div>`;
                    }).join('')
                    : '<span class="text-[#546358]">Open for matching buyers</span>';

                return `
                    <tr class="hover:bg-[#f7f6f0]">
                        <td class="py-3 pr-3 font-bold text-[#103d2a]">${escapeHtml(farmer.name || 'Registered Farmer')}<span class="block text-[10px] text-[#546358] font-normal">${escapeHtml(farmer.phone || farmer.mobile || '--')} • ${escapeHtml(c.district || farmer.district || '')}, ${escapeHtml(c.state || farmer.state || '')}</span></td>
                        <td class="py-3 px-3 font-semibold">${escapeHtml(c.cropName)} (${escapeHtml(c.variety || 'Standard')})<span class="block text-[10px] text-[#546358] font-normal">${escapeHtml(c.quantityQtl)} qtl • ${escapeHtml(c.grade || '')}</span></td>
                        <td class="py-3 px-3 font-bold text-[#10a36a]">₹${Number(c.expectedPricePerQtl || 0).toLocaleString('en-IN')}/qtl<span class="block text-[10px] text-[#546358] font-normal">Min: ₹${Number(c.minAcceptablePricePerQtl || 0).toLocaleString('en-IN')}/qtl</span></td>
                        <td class="py-3 px-3">${escapeHtml(c.preferredMandi || 'Auto-Select Best Mandi')}<span class="block text-[10px] text-[#546358]">${escapeHtml(c.district)}, ${escapeHtml(c.state)}</span></td>
                        <td class="py-3 pl-3">${buyerBadges}</td>
                    </tr>
                `;
            }).join('');
    }

    if (tbody) {
        const deals = adminData.deals || [];
        tbody.innerHTML = deals.length === 0
            ? '<tr><td colspan="6" class="py-6 text-center text-[#546358]">No mandi deals recorded yet.</td></tr>'
            : deals.map(d => {
                const fSnap = d.farmerSnapshot || {};
                const fDoc = d.farmerId || {};
                const farmerName = fSnap.name || fDoc.name || 'Registered Farmer';
                const farmerLoc = [fSnap.district || fDoc.district, fSnap.state || fDoc.state].filter(Boolean).join(', ');
                const farmerPhone = fDoc.phone || fDoc.mobile || '';

                const bSnap = d.buyerSnapshot || {};
                const bDoc = d.buyerId || {};
                const buyerName = bSnap.businessName || bDoc.businessName || 'Buyer';
                const buyerCode = bSnap.buyerCode || bDoc.buyerCode || '';
                const buyerCat = bSnap.category || bDoc.category || '';
                const buyerContact = [bDoc.mobile, bDoc.email].filter(Boolean).join(' • ');
                const buyerLoc = bSnap.location || bDoc.location || bDoc.state || '';

                const cSnap = d.cropSnapshot || {};
                const cDoc = d.cropId || {};
                const commodity = cSnap.commodity || cDoc.cropName || '--';
                const variety = cSnap.variety || cDoc.variety || '';
                const qty = cSnap.quantityQtl || cDoc.quantityQtl || 0;
                const mandi = cSnap.mandi || cDoc.preferredMandi || '--';

                return `
                    <tr class="hover:bg-[#f7f6f0]">
                        <td class="py-3 pr-3 font-bold text-[#103d2a]">${escapeHtml(d.dealCode || d._id)}</td>
                        <td class="py-3 px-3 font-semibold text-[#103d2a]">${escapeHtml(farmerName)}<span class="block text-[10px] text-[#546358] font-normal">${escapeHtml(farmerPhone ? `${farmerPhone} • ` : '')}${escapeHtml(farmerLoc || '--')}</span></td>
                        <td class="py-3 px-3 font-semibold text-[#103d2a]">${escapeHtml(buyerName)} ${buyerCode ? `(${escapeHtml(buyerCode)})` : ''}<span class="block text-[10px] text-[#546358] font-normal">${escapeHtml(buyerCat)}${buyerLoc ? ` • ${escapeHtml(buyerLoc)}` : ''}</span><span class="block text-[10px] text-[#546358] font-normal">${escapeHtml(buyerContact)}</span></td>
                        <td class="py-3 px-3 font-semibold">${escapeHtml(commodity)} ${variety ? `(${escapeHtml(variety)})` : ''}<span class="block text-[10px] text-[#546358] font-normal">${escapeHtml(qty)} qtl • ${escapeHtml(mandi)}</span></td>
                        <td class="py-3 px-3 font-bold text-[#10a36a]">₹${Number(d.agreedPricePerQtl || 0).toLocaleString('en-IN')}/qtl<span class="block text-[10px] text-[#546358] font-normal">Net: ₹${Number(d.netRevenue || d.grossRevenue || 0).toLocaleString('en-IN')}</span></td>
                        <td class="py-3 pl-3"><span class="px-2 py-0.5 rounded-full bg-[#dcf4e6] text-[#0b6b43] font-bold">${escapeHtml(d.status || 'Active')}</span></td>
                    </tr>
                `;
            }).join('');
    }
}

window.handleFarmerDecision = async function (farmerId, decision) {
    let reason = '';
    if (decision === 'REJECT') {
        reason = prompt('Enter rejection reason (optional):', 'Incomplete farm details') || 'Rejected by Admin';
    }
    try {
        const res = await adminFetch(`/api/admin/farmers/${farmerId}/decision`, {
            method: 'PATCH',
            body: JSON.stringify({ decision, reason })
        });
        if (res && res.success) {
            await loadAdminOverview();
        } else {
            alert(res.message || 'Failed to update farmer approval');
        }
    } catch (err) {
        alert(err.message);
    }
};

window.handleBuyerDecision = async function (buyerId, decision) {
    let reason = '';
    if (decision === 'REJECT') {
        reason = prompt('Enter rejection reason (optional):', 'Incomplete business verification') || 'Rejected by Admin';
    }
    try {
        const res = await adminFetch(`/api/admin/buyers/${buyerId}/decision`, {
            method: 'PATCH',
            body: JSON.stringify({ decision, reason })
        });
        if (res && res.success) {
            await loadAdminOverview();
        } else {
            alert(res.message || 'Failed to update buyer');
        }
    } catch (err) {
        alert(err.message);
    }
};

window.handleOrderStatusChange = async function (orderNumber, orderStatus) {
    try {
        const res = await adminFetch(`/api/admin/orders/${encodeURIComponent(orderNumber)}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ orderStatus })
        });
        if (res && res.success) {
            await loadAdminOverview();
        } else {
            alert(res.message || 'Failed to update order status');
        }
    } catch (err) {
        alert(err.message);
    }
};

document.addEventListener('DOMContentLoaded', () => {
    const loginForm = document.getElementById('admin-login-form');
    const loginError = document.getElementById('admin-login-error');

    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (loginError) loginError.classList.add('hidden');
            const username = document.getElementById('admin-username').value.trim();
            const password = document.getElementById('admin-password').value;

            try {
                const res = await fetch('/api/admin/login', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username, password })
                });
                const data = await res.json();
                if (!res.ok || !data.success) {
                    if (loginError) {
                        loginError.textContent = data.message || 'Invalid credentials';
                        loginError.classList.remove('hidden');
                    }
                    return;
                }
                localStorage.setItem(ADMIN_TOKEN_KEY, data.token);
                showDashboardView();
            } catch (err) {
                if (loginError) {
                    loginError.textContent = 'Network error connecting to Admin API';
                    loginError.classList.remove('hidden');
                }
            }
        });
    }

    document.querySelectorAll('.admin-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => switchAdminTab(btn.getAttribute('data-tab')));
    });

    document.getElementById('admin-refresh-btn')?.addEventListener('click', loadAdminOverview);
    document.getElementById('admin-logout-btn')?.addEventListener('click', () => {
        localStorage.removeItem(ADMIN_TOKEN_KEY);
        showLoginView();
    });

    document.getElementById('farmer-search-input')?.addEventListener('input', renderFarmersTable);
    document.getElementById('buyer-search-input')?.addEventListener('input', renderBuyersTable);
    document.getElementById('order-search-input')?.addEventListener('input', renderOrdersTable);
    document.getElementById('product-search-input')?.addEventListener('input', renderProductsTable);

    document.querySelectorAll('.order-filter-pill').forEach(btn => {
        btn.addEventListener('click', () => {
            activeOrderFilter = btn.getAttribute('data-order-filter') || 'all';
            document.querySelectorAll('.order-filter-pill').forEach(b => {
                b.className = b === btn
                    ? 'order-filter-pill px-3 py-1 rounded-full text-xs font-bold bg-[#103d2a] text-white'
                    : 'order-filter-pill px-3 py-1 rounded-full text-xs font-bold bg-[#f7f6f0] text-[#546358] border border-[#dfe6dc]';
            });
            renderOrdersTable();
        });
    });

    document.getElementById('admin-add-product-btn')?.addEventListener('click', () => {
        document.getElementById('admin-product-modal')?.classList.remove('hidden');
    });

    document.getElementById('admin-product-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
            const payload = {
                name: document.getElementById('prod-name').value.trim(),
                category: document.getElementById('prod-category').value,
                brand: document.getElementById('prod-brand').value.trim(),
                price: Number(document.getElementById('prod-price').value),
                originalPrice: Number(document.getElementById('prod-mrp').value) || undefined,
                stock: Number(document.getElementById('prod-stock').value),
                packageSize: document.getElementById('prod-size').value.trim(),
                image: document.getElementById('prod-image').value.trim(),
                description: document.getElementById('prod-desc').value.trim()
            };
            const res = await adminFetch('/api/admin/products', { method: 'POST', body: JSON.stringify(payload) });
            if (res && res.success) {
                e.target.reset();
                closeProductModal();
                await loadAdminOverview();
            } else {
                alert(res.message || 'Failed to add product');
            }
        } catch (err) {
            alert(err.message);
        }
    });

    if (getAdminToken()) {
        showDashboardView();
    } else {
        showLoginView();
    }
});
