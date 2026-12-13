'use strict';

// 6. SELL & TRANSPORT LOGISTICS MODULE
// ==========================================
function renderSellLogistics() {
    // Mandi ticker
    const ticker = document.getElementById('sell-mandi-ticker');
    if (ticker) {
        ticker.innerHTML = window.AGRIMITRA_DATA.mandiPrices.map(m => `
            <div class="flex items-center justify-between p-3 bg-surface rounded-xl border border-surface-variant">
                <div>
                    <div class="flex items-center gap-1.5">
                        <span class="font-label-bold text-primary text-[15px]">${m.crop}</span>
                        <span class="text-[11px] text-on-surface-variant font-caption">(${m.mandi})</span>
                    </div>
                    <span class="font-headline-md text-primary text-[16px] font-bold">₹${m.price}<span class="text-[12px] font-normal text-on-surface-variant">/${m.unit}</span></span>
                </div>
                <span class="px-2.5 py-1 rounded-full font-label-bold text-caption text-[12px] ${m.trend === 'up' ? 'bg-secondary-container text-on-secondary-container' : 'bg-error-container text-on-error-container'}">
                    ${m.change}
                </span>
            </div>
        `).join('');
    }

    // Book Transport button
    const bookTransportBtn = document.getElementById('sell-book-transport-btn');
    if (bookTransportBtn) {
        bookTransportBtn.onclick = () => openTransportModal();
    }
}

function openTransportModal() {
    const modal = document.getElementById('transport-modal');
    if (!modal) return;

    modal.classList.remove('hidden');

    const vehicleOptions = document.getElementById('transport-vehicles-container');
    if (vehicleOptions) {
        vehicleOptions.innerHTML = AppState.vehicles.map((v, i) => `
            <label class="flex items-center justify-between p-3 bg-surface rounded-xl border border-surface-variant cursor-pointer hover:border-secondary transition-colors">
                <div class="flex items-center gap-3">
                    <input type="radio" name="selected-vehicle" value="${v.id}" ${i === 0 ? 'checked' : ''} class="text-secondary focus:ring-secondary">
                    <span class="material-symbols-outlined text-[24px] text-primary">${v.icon}</span>
                    <div>
                        <h5 class="font-label-bold text-[14px] text-primary">${v.name}</h5>
                        <p class="font-caption text-on-surface-variant text-[12px]">${v.capacity} • ${v.eta}</p>
                    </div>
                </div>
                <span class="font-headline-md text-primary font-bold text-[16px]">₹${v.estCost}</span>
            </label>
        `).join('');
    }

    document.getElementById('transport-confirm-btn').onclick = () => {
        modal.classList.add('hidden');
        showToast('🚚 Transport booked! Mini Truck HR45-B-1290 dispatched to your farm.', 'local_shipping', 5000);
    };

    document.getElementById('transport-cancel-btn').onclick = () => modal.classList.add('hidden');
}

// ==========================================
