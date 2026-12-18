'use strict';

// ==========================================
// 5. AGRI MARKETPLACE & CART MODULE
// ==========================================
// ==========================================
// 5. AGRIMARKETPLACE MODULE (BACKEND-CONNECTED)
// ==========================================
const MarketState = {
    q: '',
    category: 'all',
    maxPrice: '',
    brand: '',
    crop: '',
    organic: '',
    seller: '',
    inStock: false,
    sort: 'popular',
    page: 1,
    limit: 8,
    categories: [],
    products: [],
    sections: { featured: [], bestSellers: [], recentlyAdded: [], specialOffers: [] },
    activeHighlight: 'featured',
    facets: { brands: [], crops: [], sellers: [] },
    pagination: { total: 0, page: 1, totalPages: 1 },
    wishlistProducts: [],
    compareIds: [],
    serverCart: null,
    listenersBound: false,
};

function isUserAuthenticated() {
    return Boolean(window.AgriMitraAPI && window.AgriMitraAPI.auth && window.AgriMitraAPI.auth.isLoggedIn());
}

function renderMarketplaceSkeletons(count = 4) {
    const grid = document.getElementById('marketplace-products-grid');
    if (!grid) return;
    grid.innerHTML = Array.from({ length: count }).map(() => `
        <div class="bg-surface-container-lowest rounded-2xl sm:rounded-3xl p-3 sm:p-4 border border-surface-container-high animate-pulse space-y-3">
            <div class="w-full h-32 sm:h-40 rounded-2xl bg-surface-variant"></div>
            <div class="h-3 bg-surface-variant rounded w-1/2"></div>
            <div class="h-4 bg-surface-variant rounded w-4/5"></div>
            <div class="h-3 bg-surface-variant rounded w-2/3"></div>
            <div class="h-8 bg-surface-variant rounded-full w-full"></div>
        </div>
    `).join('');
}

function buildProductCardHtml(prod, compact = false) {
    const pid = prod._id || prod.sku || prod.id;
    const img = (prod.images && prod.images[0]) || prod.image || '';
    const sellerName = prod.seller?.businessName || prod.dealer || 'Verified Agri Dealer';
    const isVerifiedSeller = prod.seller ? prod.seller.verified : Boolean(prod.verifiedDealer);
    const isWishlisted = MarketState.wishlistProducts.some(w => (w._id || w.sku) === pid || w.sku === prod.sku);
    const isCompared = MarketState.compareIds.includes(pid);
    const stockNum = typeof prod.stock === 'number' ? prod.stock : (prod.inStock ? 25 : 0);
    const outOfStock = stockNum <= 0;
    const discountLabel = prod.discountLabel || (prod.originalPrice > prod.price ? `${Math.round(((prod.originalPrice - prod.price) / prod.originalPrice) * 100)}% OFF` : '');
    const fallbackSvg = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200' viewBox='0 0 200 200'%3E%3Crect fill='%23eef5f0' width='200' height='200'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%23116c4a' font-family='sans-serif' font-size='14'%3EAgriMitra%3C/text%3E%3C/svg%3E";

    return `
        <div class="product-card-premium bg-surface-container-lowest rounded-2xl sm:rounded-3xl p-2.5 sm:p-4 card-shadow border border-surface-container-high relative overflow-hidden flex flex-col justify-between gap-2" id="prod-card-${prod.sku || pid}">
            <div class="relative w-full h-28 sm:h-40 rounded-xl sm:rounded-2xl overflow-hidden bg-surface-container cursor-pointer mkt-view-detail-trigger" data-product-id="${pid}">
                <img src="${img || fallbackSvg}" onerror="this.onerror=null;this.src='${fallbackSvg}';" alt="${prod.name}" class="w-full h-full object-cover transition-transform duration-300"/>
                ${discountLabel ? `<span class="absolute top-2 left-2 bg-secondary text-on-secondary font-bold text-[9px] sm:text-[10px] px-2 py-0.5 rounded-full shadow-xs">${discountLabel}</span>` : ''}
                <button type="button" class="mkt-wishlist-btn absolute top-2 right-2 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-surface/90 backdrop-blur-xs flex items-center justify-center shadow-xs transition-transform active:scale-90" data-product-id="${pid}" title="Wishlist">
                    <span class="material-symbols-outlined text-[16px] sm:text-[18px] ${isWishlisted ? 'text-error' : 'text-on-surface-variant'}" style="font-variation-settings: 'FILL' ${isWishlisted ? 1 : 0};">favorite</span>
                </button>
                <span class="absolute bottom-2 left-2 bg-surface/90 text-primary font-bold text-[9px] sm:text-[10px] px-2 py-0.5 rounded-md border border-surface-variant">${prod.packageSize || prod.packSize || ''}</span>
            </div>

            <div class="flex-1 flex flex-col justify-between space-y-1.5">
                <div>
                    <div class="flex items-center justify-between gap-1 text-[10px] text-secondary font-bold">
                        <span class="truncate uppercase">${prod.brand || ''}</span>
                        <span class="flex items-center gap-0.5 text-primary shrink-0">
                            <span class="material-symbols-outlined text-[12px] text-amber-500" style="font-variation-settings:'FILL' 1;">star</span>
                            <span>${Number(prod.rating || 0).toFixed(1)}</span>
                        </span>
                    </div>
                    <h3 class="text-xs sm:text-sm font-bold text-primary line-clamp-2 mt-0.5 cursor-pointer hover:underline mkt-view-detail-trigger" data-product-id="${pid}">${prod.name}</h3>
                    <div class="flex items-center gap-1 mt-1 text-[10px] text-on-surface-variant truncate">
                        <span class="truncate">${sellerName}</span>
                        ${isVerifiedSeller ? '<span class="material-symbols-outlined text-secondary text-[13px] shrink-0" style="font-variation-settings:\'FILL\' 1;" title="Verified Seller">verified</span>' : ''}
                    </div>
                </div>

                <div class="flex items-center justify-between gap-1 text-[10px] pt-0.5">
                    <span class="font-bold ${outOfStock ? 'text-error' : stockNum <= 10 ? 'text-amber-700' : 'text-secondary'}">
                        ${outOfStock ? 'Out of Stock' : stockNum <= 10 ? `Only ${stockNum} left` : `In Stock (${stockNum})`}
                    </span>
                    ${!compact ? `
                    <label class="flex items-center gap-1 cursor-pointer text-on-surface-variant font-semibold">
                        <input type="checkbox" class="mkt-compare-check rounded text-secondary focus:ring-secondary w-3.5 h-3.5" data-product-id="${pid}" ${isCompared ? 'checked' : ''}/>
                        <span>Compare</span>
                    </label>` : ''}
                </div>
            </div>

            <div class="pt-2 border-t border-surface-variant/60 space-y-2 mt-auto">
                <div class="flex items-baseline gap-1.5 flex-wrap">
                    <span class="text-sm sm:text-lg font-extrabold text-primary">₹${Number(prod.price).toLocaleString('en-IN')}</span>
                    ${prod.originalPrice > prod.price ? `<span class="text-[10px] sm:text-xs text-on-surface-variant line-through">₹${Number(prod.originalPrice).toLocaleString('en-IN')}</span>` : ''}
                </div>
                <div class="flex gap-1.5">
                    <button type="button" class="mkt-view-detail-trigger flex-1 py-2 px-2 rounded-xl bg-surface-container hover:bg-surface-variant text-primary font-bold text-[10px] sm:text-xs transition-all text-center" data-product-id="${pid}">${t('mktDetails') || 'Details'}</button>
                    <button type="button" class="add-to-cart-btn flex-1 py-2 px-2 rounded-xl ${outOfStock ? 'bg-surface-variant text-on-surface-variant cursor-not-allowed' : 'bg-primary hover:bg-primary-container text-on-primary'} font-bold text-[10px] sm:text-xs flex items-center justify-center gap-1 active:scale-95 transition-all" data-product-id="${pid}" ${outOfStock ? 'disabled' : ''}>
                        <span class="material-symbols-outlined text-[14px]">shopping_cart</span>
                        <span>${outOfStock ? 'Sold Out' : (t('mktAdd') || 'Add')}</span>
                    </button>
                </div>
            </div>
        </div>
    `;
}

function bindProductGridEvents(rootEl) {
    if (!rootEl) return;
    rootEl.querySelectorAll('.add-to-cart-btn').forEach(btn => {
        btn.onclick = () => addToCart(btn.getAttribute('data-product-id'));
    });
    rootEl.querySelectorAll('.mkt-view-detail-trigger').forEach(el => {
        el.onclick = () => openProductDetailModal(el.getAttribute('data-product-id'));
    });
    rootEl.querySelectorAll('.mkt-wishlist-btn').forEach(btn => {
        btn.onclick = (e) => {
            e.stopPropagation();
            toggleWishlistItem(btn.getAttribute('data-product-id'));
        };
    });
    rootEl.querySelectorAll('.mkt-compare-check').forEach(chk => {
        chk.onchange = () => toggleCompareProduct(chk.getAttribute('data-product-id'), chk);
    });
}

function renderCategoryTabs() {
    const bar = document.getElementById('mkt-categories-bar');
    if (!bar) return;
    const cats = [{ slug: 'all', name: 'All Products', icon: 'apps' }, ...MarketState.categories];
    bar.innerHTML = cats.map(c => {
        const active = MarketState.category === c.slug;
        return `
            <button type="button" class="market-category-btn px-3.5 py-2 rounded-full font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shadow-xs transition-all shrink-0 ${active ? 'bg-primary text-on-primary' : 'bg-surface-container-lowest text-primary border border-surface-container-high hover:bg-surface-variant'}" data-category="${c.slug}">
                <span class="material-symbols-outlined text-[15px]">${c.icon || 'category'}</span>
                <span>${c.name}</span>
            </button>
        `;
    }).join('');

    bar.querySelectorAll('.market-category-btn').forEach(btn => {
        btn.onclick = () => {
            MarketState.category = btn.getAttribute('data-category');
            MarketState.page = 1;
            loadMarketplaceCatalog();
        };
    });
}

function populateMarketplaceFacets() {
    const { brands = [], crops = [], sellers = [] } = MarketState.facets;
    const fillSelect = (id, list, placeholder, currentVal, isSeller = false) => {
        const el = document.getElementById(id);
        if (!el) return;
        const opts = [`<option value="">${placeholder}</option>`];
        list.forEach(item => {
            const val = isSeller ? item.id : item;
            const label = isSeller ? item.name : item;
            opts.push(`<option value="${val}" ${String(currentVal) === String(val) ? 'selected' : ''}>${label}</option>`);
        });
        el.innerHTML = opts.join('');
    };
    fillSelect('mkt-filter-brand', brands, 'All Brands', MarketState.brand);
    fillSelect('mkt-m-brand', brands, 'All Brands', MarketState.brand);
    fillSelect('mkt-filter-crop', crops, 'All Crops', MarketState.crop);
    fillSelect('mkt-m-crop', crops, 'All Crops', MarketState.crop);
    fillSelect('mkt-filter-seller', sellers, 'All Verified Sellers', MarketState.seller, true);
    fillSelect('mkt-m-seller', sellers, 'All Verified Sellers', MarketState.seller, true);
}

function renderActiveFilterChips() {
    const container = document.getElementById('mkt-active-filters');
    const clearBtn = document.getElementById('mkt-clear-filters-btn');
    if (!container) return;

    const chips = [];
    if (MarketState.q) chips.push({ key: 'q', label: `Search: "${MarketState.q}"` });
    if (MarketState.category !== 'all') chips.push({ key: 'category', label: `Category: ${MarketState.category}` });
    if (MarketState.maxPrice) chips.push({ key: 'maxPrice', label: `Under ₹${MarketState.maxPrice}` });
    if (MarketState.brand) chips.push({ key: 'brand', label: `Brand: ${MarketState.brand}` });
    if (MarketState.crop) chips.push({ key: 'crop', label: `Crop: ${MarketState.crop}` });
    if (MarketState.organic === 'true') chips.push({ key: 'organic', label: 'Organic Only' });
    if (MarketState.organic === 'false') chips.push({ key: 'organic', label: 'Conventional Only' });
    if (MarketState.seller) chips.push({ key: 'seller', label: 'Seller Filtered' });
    if (MarketState.inStock) chips.push({ key: 'inStock', label: 'In Stock' });

    container.innerHTML = chips.map(ch => `
        <button type="button" class="mkt-chip-remove px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-bold flex items-center gap-1" data-key="${ch.key}">
            <span>${ch.label}</span>
            <span class="material-symbols-outlined text-[12px]">close</span>
        </button>
    `).join('');

    if (clearBtn) clearBtn.classList.toggle('hidden', chips.length === 0);

    container.querySelectorAll('.mkt-chip-remove').forEach(btn => {
        btn.onclick = () => {
            const k = btn.getAttribute('data-key');
            if (k === 'category') MarketState.category = 'all';
            else if (k === 'inStock') MarketState.inStock = false;
            else MarketState[k] = '';
            syncFilterInputsFromState();
            MarketState.page = 1;
            loadMarketplaceCatalog();
        };
    });
}

function syncFilterInputsFromState() {
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    const setChk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = Boolean(v); };
    setVal('mkt-search-input', MarketState.q);
    setVal('mkt-filter-price', MarketState.maxPrice);
    setVal('mkt-m-price', MarketState.maxPrice);
    setVal('mkt-filter-brand', MarketState.brand);
    setVal('mkt-m-brand', MarketState.brand);
    setVal('mkt-filter-crop', MarketState.crop);
    setVal('mkt-m-crop', MarketState.crop);
    setVal('mkt-filter-organic', MarketState.organic);
    setVal('mkt-m-organic', MarketState.organic);
    setVal('mkt-filter-seller', MarketState.seller);
    setVal('mkt-m-seller', MarketState.seller);
    setChk('mkt-filter-instock', MarketState.inStock);
    setChk('mkt-m-instock', MarketState.inStock);
    setVal('mkt-sort-select', MarketState.sort);
}

function renderHighlightsSection() {
    const grid = document.getElementById('mkt-highlights-grid');
    if (!grid) return;
    const list = MarketState.sections[MarketState.activeHighlight] || [];
    if (list.length === 0) {
        grid.innerHTML = `<p class="col-span-full text-xs text-on-surface-variant text-center py-4">No products in this section yet.</p>`;
        return;
    }
    grid.innerHTML = list.map(p => buildProductCardHtml(p, true)).join('');
    bindProductGridEvents(grid);
}

function renderMarketplacePagination() {
    const pagEl = document.getElementById('mkt-pagination');
    if (!pagEl) return;
    const { page, totalPages } = MarketState.pagination;
    if (totalPages <= 1) {
        pagEl.innerHTML = '';
        return;
    }
    const btns = [];
    btns.push(`<button type="button" class="mkt-page-btn px-3 py-1.5 rounded-xl text-xs font-bold ${page <= 1 ? 'bg-surface-variant text-on-surface-variant opacity-50' : 'bg-surface-container text-primary'}" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>Prev</button>`);
    for (let i = 1; i <= totalPages; i++) {
        btns.push(`<button type="button" class="mkt-page-btn px-3 py-1.5 rounded-xl text-xs font-bold ${i === page ? 'bg-primary text-on-primary' : 'bg-surface-container text-primary'}" data-page="${i}">${i}</button>`);
    }
    btns.push(`<button type="button" class="mkt-page-btn px-3 py-1.5 rounded-xl text-xs font-bold ${page >= totalPages ? 'bg-surface-variant text-on-surface-variant opacity-50' : 'bg-surface-container text-primary'}" data-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''}>Next</button>`);
    pagEl.innerHTML = btns.join('');
    pagEl.querySelectorAll('.mkt-page-btn').forEach(btn => {
        btn.onclick = () => {
            const targetPage = parseInt(btn.getAttribute('data-page'), 10);
            if (targetPage >= 1 && targetPage <= totalPages) {
                MarketState.page = targetPage;
                loadMarketplaceCatalog();
            }
        };
    });
}

async function loadMarketplaceCatalog() {
    renderCategoryTabs();
    renderActiveFilterChips();
    renderMarketplaceSkeletons(4);

    const hasActiveFilters = Boolean(
        MarketState.q ||
        MarketState.category !== 'all' ||
        MarketState.maxPrice ||
        MarketState.brand ||
        MarketState.crop ||
        MarketState.organic ||
        MarketState.seller ||
        MarketState.inStock
    );
    const highlightsWrap = document.getElementById('mkt-highlights-wrapper');
    if (highlightsWrap) {
        highlightsWrap.classList.toggle('hidden', hasActiveFilters);
    }

    const grid = document.getElementById('marketplace-products-grid');
    const countEl = document.getElementById('mkt-product-count');

    try {
        const res = await window.AgriMitraAPI.marketplace.getProducts({
            q: MarketState.q,
            category: MarketState.category,
            maxPrice: MarketState.maxPrice,
            brand: MarketState.brand,
            crop: MarketState.crop,
            organic: MarketState.organic,
            seller: MarketState.seller,
            inStock: MarketState.inStock ? 'true' : '',
            sort: MarketState.sort,
            page: MarketState.page,
            limit: MarketState.limit,
        });

        if (res && res.success) {
            MarketState.products = res.products || [];
            MarketState.pagination = res.pagination || { total: 0, page: 1, totalPages: 1 };
            if (res.facets) {
                MarketState.facets = res.facets;
                populateMarketplaceFacets();
            }
            if (res.sections) {
                MarketState.sections = res.sections;
                renderHighlightsSection();
            }

            if (countEl) {
                countEl.textContent = `Showing ${MarketState.products.length} of ${MarketState.pagination.total} products`;
            }

            if (grid) {
                if (MarketState.products.length === 0) {
                    grid.innerHTML = `
                        <div class="col-span-full bg-surface-container-lowest rounded-3xl p-8 text-center space-y-2 border border-surface-variant">
                            <span class="material-symbols-outlined text-[42px] text-on-surface-variant">inventory_2</span>
                            <h4 class="text-base font-bold text-primary">No matching products found</h4>
                            <p class="text-xs text-on-surface-variant">Try clearing some filters or searching with a different keyword.</p>
                        </div>
                    `;
                } else {
                    grid.innerHTML = MarketState.products.map(p => buildProductCardHtml(p, false)).join('');
                    bindProductGridEvents(grid);
                }
            }
            renderMarketplacePagination();
        }
    } catch (err) {
        if (grid) {
            grid.innerHTML = `<p class="col-span-full text-xs text-error text-center py-6">Could not load AgriMarketplace catalog. Please check server connection.</p>`;
        }
    }
}

function bindMarketplaceListenersOnce() {
    if (MarketState.listenersBound) return;
    MarketState.listenersBound = true;

    const catBar = document.getElementById('mkt-categories-bar');
    if (catBar && !catBar.dataset.scrollBound) {
        catBar.dataset.scrollBound = 'true';
        catBar.classList.add('cursor-grab');

        // 1. Mouse wheel vertical -> horizontal scroll
        catBar.addEventListener('wheel', (e) => {
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                e.preventDefault();
                catBar.scrollLeft += e.deltaY;
            }
        }, { passive: false });

        // 2. Click-and-drag horizontal scroll + cursor-edge gentle pan
        let isDragging = false;
        let dragStartX = 0;
        let dragStartScroll = 0;
        let hasDragged = false;

        catBar.addEventListener('mousedown', (e) => {
            isDragging = true;
            hasDragged = false;
            dragStartX = e.pageX - catBar.offsetLeft;
            dragStartScroll = catBar.scrollLeft;
            catBar.classList.add('cursor-grabbing');
        });
        window.addEventListener('mouseup', () => {
            isDragging = false;
            catBar.classList.remove('cursor-grabbing');
        });
        catBar.addEventListener('mousemove', (e) => {
            if (isDragging) {
                e.preventDefault();
                const x = e.pageX - catBar.offsetLeft;
                const walk = (x - dragStartX) * 1.4;
                if (Math.abs(walk) > 4) hasDragged = true;
                catBar.scrollLeft = dragStartScroll - walk;
                return;
            }
            // Pan smoothly when cursor moves across the left/right edges
            const rect = catBar.getBoundingClientRect();
            const maxScroll = catBar.scrollWidth - catBar.clientWidth;
            if (maxScroll > 0) {
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                if (ratio < 0.2 || ratio > 0.8) {
                    catBar.scrollLeft = ratio * maxScroll;
                }
            }
        });
        catBar.addEventListener('click', (e) => {
            if (hasDragged) {
                e.preventDefault();
                e.stopPropagation();
                hasDragged = false;
            }
        }, true);
    }

    const searchInput = document.getElementById('mkt-search-input');
    const clearSearchBtn = document.getElementById('mkt-search-clear-btn');
    let searchTimer = null;
    if (searchInput) {
        searchInput.addEventListener('input', () => {
            clearTimeout(searchTimer);
            if (clearSearchBtn) clearSearchBtn.classList.toggle('hidden', !searchInput.value.trim());
            searchTimer = setTimeout(() => {
                MarketState.q = searchInput.value.trim();
                MarketState.page = 1;
                loadMarketplaceCatalog();
            }, 300);
        });
        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                clearTimeout(searchTimer);
                MarketState.q = searchInput.value.trim();
                MarketState.page = 1;
                loadMarketplaceCatalog();
            }
        });
    }
    if (clearSearchBtn && searchInput) {
        clearSearchBtn.onclick = () => {
            searchInput.value = '';
            clearSearchBtn.classList.add('hidden');
            MarketState.q = '';
            MarketState.page = 1;
            loadMarketplaceCatalog();
        };
    }

    const bindSelectFilter = (id, key) => {
        const el = document.getElementById(id);
        if (el) {
            el.onchange = () => {
                MarketState[key] = el.value;
                MarketState.page = 1;
                loadMarketplaceCatalog();
            };
        }
    };
    bindSelectFilter('mkt-filter-price', 'maxPrice');
    bindSelectFilter('mkt-filter-brand', 'brand');
    bindSelectFilter('mkt-filter-crop', 'crop');
    bindSelectFilter('mkt-filter-organic', 'organic');
    bindSelectFilter('mkt-filter-seller', 'seller');
    bindSelectFilter('mkt-sort-select', 'sort');

    const inStockEl = document.getElementById('mkt-filter-instock');
    if (inStockEl) {
        inStockEl.onchange = () => {
            MarketState.inStock = inStockEl.checked;
            MarketState.page = 1;
            loadMarketplaceCatalog();
        };
    }

    const clearAllFilters = () => {
        MarketState.q = '';
        MarketState.category = 'all';
        MarketState.maxPrice = '';
        MarketState.brand = '';
        MarketState.crop = '';
        MarketState.organic = '';
        MarketState.seller = '';
        MarketState.inStock = false;
        MarketState.page = 1;
        syncFilterInputsFromState();
        loadMarketplaceCatalog();
    };
    document.getElementById('mkt-clear-filters-btn')?.addEventListener('click', clearAllFilters);

    // Mobile Filter Drawer
    const filterDrawer = document.getElementById('mkt-filter-drawer');
    document.getElementById('mkt-mobile-filter-btn')?.addEventListener('click', () => filterDrawer?.classList.remove('hidden'));
    document.getElementById('mkt-filter-drawer-close')?.addEventListener('click', () => filterDrawer?.classList.add('hidden'));
    document.getElementById('mkt-m-clear')?.addEventListener('click', () => {
        clearAllFilters();
        filterDrawer?.classList.add('hidden');
    });
    document.getElementById('mkt-m-apply')?.addEventListener('click', () => {
        MarketState.maxPrice = document.getElementById('mkt-m-price')?.value || '';
        MarketState.brand = document.getElementById('mkt-m-brand')?.value || '';
        MarketState.crop = document.getElementById('mkt-m-crop')?.value || '';
        MarketState.organic = document.getElementById('mkt-m-organic')?.value || '';
        MarketState.seller = document.getElementById('mkt-m-seller')?.value || '';
        MarketState.inStock = Boolean(document.getElementById('mkt-m-instock')?.checked);
        MarketState.page = 1;
        syncFilterInputsFromState();
        filterDrawer?.classList.add('hidden');
        loadMarketplaceCatalog();
    });

    // Highlight tabs
    document.querySelectorAll('.mkt-highlight-tab').forEach(tab => {
        tab.onclick = () => {
            MarketState.activeHighlight = tab.getAttribute('data-section');
            document.querySelectorAll('.mkt-highlight-tab').forEach(tBtn => {
                const active = tBtn === tab;
                tBtn.className = `mkt-highlight-tab px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap ${active ? 'bg-primary text-on-primary' : 'bg-surface-container text-primary'}`;
            });
            renderHighlightsSection();
        };
    });

    // Top action buttons
    document.getElementById('mkt-open-cart-btn')?.addEventListener('click', () => {
        const drawer = document.getElementById('cart-drawer');
        if (drawer) {
            drawer.classList.remove('hidden');
            setTimeout(() => drawer.querySelector('.drawer-slide')?.classList.remove('translate-x-full'), 10);
            renderCartDrawer();
        }
    });
    document.getElementById('mkt-open-wishlist-btn')?.addEventListener('click', openWishlistModal);
    document.getElementById('mkt-open-orders-btn')?.addEventListener('click', openOrdersModal);
    document.getElementById('mkt-open-assistant-btn')?.addEventListener('click', () => {
        document.getElementById('mkt-assistant-modal')?.classList.remove('hidden');
    });

    // Modal closes
    document.getElementById('mkt-detail-close')?.addEventListener('click', () => document.getElementById('mkt-detail-modal')?.classList.add('hidden'));
    document.getElementById('mkt-compare-close')?.addEventListener('click', () => document.getElementById('mkt-compare-modal')?.classList.add('hidden'));
    document.getElementById('mkt-wishlist-close')?.addEventListener('click', () => document.getElementById('mkt-wishlist-modal')?.classList.add('hidden'));
    document.getElementById('mkt-orders-close')?.addEventListener('click', () => document.getElementById('mkt-orders-modal')?.classList.add('hidden'));
    document.getElementById('mkt-assistant-close')?.addEventListener('click', () => document.getElementById('mkt-assistant-modal')?.classList.add('hidden'));

    // Compare tray actions
    document.getElementById('mkt-compare-clear-btn')?.addEventListener('click', () => {
        MarketState.compareIds = [];
        updateCompareTray();
        loadMarketplaceCatalog();
    });
    document.getElementById('mkt-compare-open-btn')?.addEventListener('click', openCompareModal);

    // AI Assistant
    document.getElementById('mkt-assistant-send')?.addEventListener('click', () => runMarketplaceAssistant());
    document.getElementById('mkt-assistant-input')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') runMarketplaceAssistant();
    });
    document.querySelectorAll('.mkt-ai-chip').forEach(chip => {
        chip.onclick = () => {
            const q = chip.getAttribute('data-q');
            const inp = document.getElementById('mkt-assistant-input');
            if (inp) inp.value = q;
            runMarketplaceAssistant(q);
        };
    });
}

async function renderMarketplace() {
    bindMarketplaceListenersOnce();

    if (MarketState.categories.length === 0 && window.AgriMitraAPI?.marketplace) {
        try {
            const catRes = await window.AgriMitraAPI.marketplace.getCategories();
            if (catRes?.success) MarketState.categories = catRes.categories || [];
        } catch (_) {}
    }

    if (isUserAuthenticated() && window.AgriMitraAPI?.marketplace) {
        try {
            if (AppState.cart && AppState.cart.length > 0) {
                await window.AgriMitraAPI.marketplace.syncCart(AppState.cart);
                AppState.cart = [];
                saveState();
            }
            const [wlRes, cartRes] = await Promise.all([
                window.AgriMitraAPI.marketplace.getWishlist(),
                window.AgriMitraAPI.marketplace.getCart(),
            ]);
            if (wlRes?.success) {
                MarketState.wishlistProducts = wlRes.products || [];
                updateWishlistBadge();
            }
            if (cartRes?.success) {
                MarketState.serverCart = cartRes.cart;
                updateCartBadge();
            }
        } catch (_) {}
    }

    await loadMarketplaceCatalog();
}

async function highlightMarketplaceProduct(productId) {
    await openProductDetailModal(productId);
}

// ==========================================
// 5B. PRODUCT DETAIL, REVIEWS & COMPARISON
// ==========================================
async function openProductDetailModal(productId) {
    const modal = document.getElementById('mkt-detail-modal');
    const body = document.getElementById('mkt-detail-body');
    if (!modal || !body) return;

    modal.classList.remove('hidden');
    body.innerHTML = `<div class="py-12 text-center text-xs font-bold text-primary">Loading verified product details...</div>`;

    try {
        const res = await window.AgriMitraAPI.marketplace.getProduct(productId);
        if (!res?.success || !res.product) {
            body.innerHTML = `<p class="text-xs text-error text-center py-8">Product not found.</p>`;
            return;
        }
        const p = res.product;
        const reviews = res.reviews || [];
        const related = res.relatedProducts || [];
        const seller = p.seller || {};
        const images = (p.images && p.images.length) ? p.images : [''];
        const pid = p._id || p.sku;
        const isChemical = p.category === 'Pesticides & Crop Protection';
        const specRows = Object.entries(p.specifications || {}).map(([k, v]) => `
            <div class="flex justify-between py-1.5 border-b border-surface-variant/40 text-xs gap-2">
                <span class="text-on-surface-variant font-semibold">${k}</span>
                <span class="text-primary font-bold text-right">${v}</span>
            </div>
        `).join('');

        body.innerHTML = `
            <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div class="space-y-2.5">
                    <div class="w-full h-56 sm:h-72 rounded-2xl overflow-hidden bg-surface-container border border-outline-variant/30">
                        <img id="mkt-detail-main-img" src="${images[0]}" alt="${p.name}" class="w-full h-full object-cover"/>
                    </div>
                    ${images.length > 1 ? `
                    <div class="flex gap-2 overflow-x-auto pb-1">
                        ${images.map((im, i) => `<button type="button" class="mkt-thumb-btn w-14 h-14 rounded-xl overflow-hidden border-2 ${i === 0 ? 'border-primary' : 'border-transparent'} shrink-0" data-img="${im}"><img src="${im}" class="w-full h-full object-cover"/></button>`).join('')}
                    </div>` : ''}
                </div>

                <div class="space-y-3">
                    <div class="flex items-center gap-2 flex-wrap">
                        <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-secondary-container text-on-secondary-container uppercase">${p.category}</span>
                        ${p.isOrganic ? '<span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-secondary text-on-secondary">100% Organic</span>' : ''}
                        <span class="text-xs font-bold text-primary flex items-center gap-0.5">
                            <span class="material-symbols-outlined text-[15px] text-amber-500" style="font-variation-settings:'FILL' 1;">star</span>
                            ${Number(p.rating || 0).toFixed(1)} (${p.reviewsCount || 0} reviews)
                        </span>
                    </div>
                    <h3 class="text-lg sm:text-xl font-extrabold text-primary">${p.name}</h3>
                    <p class="text-xs text-on-surface-variant">Brand: <strong class="text-primary">${p.brand}</strong>${p.manufacturer ? ` • Manufacturer: <strong class="text-primary">${p.manufacturer}</strong>` : ''}</p>
                    <p class="text-xs sm:text-sm text-primary leading-relaxed">${p.description}</p>

                    <div class="p-3 bg-surface rounded-2xl border border-surface-variant flex items-center justify-between flex-wrap gap-2">
                        <div>
                            <div class="flex items-baseline gap-2">
                                <span class="text-2xl font-extrabold text-primary">₹${Number(p.price).toLocaleString('en-IN')}</span>
                                ${p.originalPrice > p.price ? `<span class="text-xs text-on-surface-variant line-through">₹${Number(p.originalPrice).toLocaleString('en-IN')}</span>` : ''}
                                ${p.discountLabel ? `<span class="text-xs font-extrabold text-secondary">${p.discountLabel}</span>` : ''}
                            </div>
                            <span class="text-[11px] text-on-surface-variant font-semibold">Pack Size: ${p.packageSize} • ${p.deliveryEstimate || '2–4 Business Days'}</span>
                        </div>
                        <span class="px-2.5 py-1 rounded-full text-[11px] font-bold ${p.stock > 0 ? 'bg-secondary-container text-on-secondary-container' : 'bg-error-container text-on-error-container'}">
                            ${p.stock > 0 ? `In Stock (${p.stock})` : 'Out of Stock'}
                        </span>
                    </div>

                    <div class="text-xs space-y-1">
                        <p><strong class="text-primary">Suitable Crops:</strong> ${(p.suitableCrops || []).join(', ') || 'General Crops'}</p>
                        ${p.dosage && p.dosage !== 'N/A' ? `<p><strong class="text-primary">Recommended Dosage:</strong> ${p.dosage}</p>` : ''}
                    </div>

                    <div class="flex gap-2 pt-1">
                        <button type="button" id="mkt-detail-add-cart" class="flex-1 py-3 rounded-full bg-primary hover:bg-primary-container text-on-primary text-xs font-bold shadow-md active:scale-95 transition-all" ${p.stock <= 0 ? 'disabled' : ''}>
                            ${p.stock > 0 ? 'Add to Cart' : 'Out of Stock'}
                        </button>
                        <button type="button" id="mkt-detail-wishlist" class="px-4 py-3 rounded-full bg-surface-container hover:bg-surface-variant text-primary text-xs font-bold flex items-center gap-1">
                            <span class="material-symbols-outlined text-[16px]">favorite</span>
                            <span>Save</span>
                        </button>
                    </div>
                </div>
            </div>

            ${isChemical ? `
            <div class="p-4 rounded-2xl bg-amber-50 border border-amber-300 space-y-1.5 text-xs">
                <div class="flex items-center gap-1.5 font-extrabold text-amber-900">
                    <span class="material-symbols-outlined text-[18px]">verified_user</span>
                    <span>Verified Manufacturer Label &amp; Safety Compliance</span>
                </div>
                ${p.complianceInfo ? `<p class="text-amber-900"><strong>Compliance:</strong> ${p.complianceInfo}</p>` : ''}
                ${p.safetyPrecautions ? `<p class="text-amber-800"><strong>Safety Precautions:</strong> ${p.safetyPrecautions}</p>` : ''}
            </div>` : ''}

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div class="p-4 bg-surface rounded-2xl border border-surface-variant space-y-2">
                    <h4 class="text-xs uppercase tracking-wider font-extrabold text-primary">Specifications</h4>
                    ${specRows || '<p class="text-xs text-on-surface-variant">Standard agricultural grade.</p>'}
                </div>
                <div class="p-4 bg-surface rounded-2xl border border-surface-variant space-y-2 text-xs">
                    <div class="flex items-center justify-between">
                        <h4 class="text-xs uppercase tracking-wider font-extrabold text-primary">Verified Seller Profile</h4>
                        ${seller.verified ? '<span class="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-bold">Verified Seller</span>' : ''}
                    </div>
                    <p class="font-bold text-primary text-sm">${seller.businessName || 'Authorized Seller'}</p>
                    <p class="text-on-surface-variant">Owner: ${seller.name || '-'} • Location: ${seller.location || '-'}</p>
                    <p class="text-on-surface-variant">Rating: ⭐ ${Number(seller.rating || 0).toFixed(1)} (${seller.reviewsCount || 0} reviews) • ${seller.complianceStatus || ''}</p>
                    ${seller.licenseNumber ? `<p class="text-[11px] text-secondary font-semibold">License: ${seller.licenseNumber}</p>` : ''}
                    ${seller.phone ? `<a href="tel:${seller.phone.replace(/\s+/g, '')}" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-primary text-on-primary text-[11px] font-bold mt-1"><span class="material-symbols-outlined text-[14px]">call</span>Contact / Inquiry</a>` : ''}
                </div>
            </div>

            <!-- Customer Reviews & Verified Purchase Review Form -->
            <div class="p-4 bg-surface rounded-2xl border border-surface-variant space-y-3">
                <div class="flex items-center justify-between">
                    <h4 class="text-sm font-extrabold text-primary">Customer Reviews (${reviews.length})</h4>
                </div>
                <div class="space-y-2 max-h-52 overflow-y-auto">
                    ${reviews.length ? reviews.map(r => `
                        <div class="p-3 bg-surface-container-lowest rounded-xl border border-surface-variant space-y-1 text-xs">
                            <div class="flex items-center justify-between">
                                <span class="font-bold text-primary">${r.reviewerName} <span class="text-[10px] text-secondary font-semibold">✔ Verified Purchase</span></span>
                                <span class="font-bold text-amber-600">${'★'.repeat(r.rating)}</span>
                            </div>
                            <p class="text-on-surface-variant">${r.comment}</p>
                            ${Array.isArray(r.images) && r.images.length ? `<div class="flex gap-1.5 pt-1">${r.images.map(im => `<img src="${im}" class="w-12 h-12 rounded-lg object-cover"/>`).join('')}</div>` : ''}
                        </div>
                    `).join('') : '<p class="text-xs text-on-surface-variant">No reviews yet. Verified purchasers can be the first to review!</p>'}
                </div>
                ${isUserAuthenticated() ? `
                <div class="pt-2 border-t border-surface-variant space-y-2">
                    <span class="text-xs font-bold text-primary block">Write a Review (Verified Purchasers)</span>
                    <div class="flex items-center gap-2">
                        <select id="mkt-rev-rating" class="bg-surface-container-lowest border border-outline-variant/40 rounded-xl px-2.5 py-1.5 text-xs font-bold text-primary">
                            <option value="5">5 ★ Excellent</option>
                            <option value="4">4 ★ Good</option>
                            <option value="3">3 ★ Average</option>
                            <option value="2">2 ★ Poor</option>
                            <option value="1">1 ★ Very Poor</option>
                        </select>
                        <input id="mkt-rev-img" type="file" accept="image/*" class="text-[11px] text-on-surface-variant"/>
                    </div>
                    <div class="flex gap-2">
                        <input id="mkt-rev-comment" type="text" placeholder="Share your field experience..." class="flex-1 bg-surface-container-lowest border border-outline-variant/40 rounded-xl px-3 py-2 text-xs text-primary"/>
                        <button id="mkt-rev-submit" type="button" class="px-4 py-2 rounded-xl bg-secondary text-on-secondary text-xs font-bold">Submit</button>
                    </div>
                </div>` : '<p class="text-[11px] text-on-surface-variant">Log in to submit a verified purchase review.</p>'}
            </div>

            ${related.length ? `
            <div class="space-y-2">
                <h4 class="text-sm font-extrabold text-primary">Related Products</h4>
                <div id="mkt-related-grid" class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">${related.map(rp => buildProductCardHtml(rp, true)).join('')}</div>
            </div>` : ''}
        `;

        body.querySelectorAll('.mkt-thumb-btn').forEach(btn => {
            btn.onclick = () => {
                const mainImg = document.getElementById('mkt-detail-main-img');
                if (mainImg) mainImg.src = btn.getAttribute('data-img');
            };
        });
        document.getElementById('mkt-detail-add-cart')?.addEventListener('click', () => addToCart(pid));
        document.getElementById('mkt-detail-wishlist')?.addEventListener('click', () => toggleWishlistItem(pid));
        bindProductGridEvents(document.getElementById('mkt-related-grid'));

        document.getElementById('mkt-rev-submit')?.addEventListener('click', async () => {
            const rating = Number(document.getElementById('mkt-rev-rating')?.value || 5);
            const comment = document.getElementById('mkt-rev-comment')?.value?.trim() || '';
            const fileInput = document.getElementById('mkt-rev-img');
            let images = [];
            if (fileInput?.files?.[0]) {
                images = [await new Promise((resolve) => {
                    const r = new FileReader();
                    r.onload = () => resolve(r.result);
                    r.readAsDataURL(fileInput.files[0]);
                })];
            }
            const revRes = await window.AgriMitraAPI.marketplace.createReview(pid, { rating, comment, images });
            if (revRes?.success) {
                showToast('Thank you! Your verified review was published.', 'check_circle');
                openProductDetailModal(pid);
                loadMarketplaceCatalog();
            } else {
                showToast(revRes?.message || 'Could not submit review', 'error');
            }
        });
    } catch (err) {
        body.innerHTML = `<p class="text-xs text-error text-center py-8">Error loading product details.</p>`;
    }
}

function toggleCompareProduct(productId, checkboxEl) {
    const idx = MarketState.compareIds.indexOf(productId);
    if (idx >= 0) {
        MarketState.compareIds.splice(idx, 1);
    } else {
        if (MarketState.compareIds.length >= 3) {
            if (checkboxEl) checkboxEl.checked = false;
            showToast('You can compare up to 3 products at a time.', 'warning');
            return;
        }
        MarketState.compareIds.push(productId);
    }
    updateCompareTray();
}

function updateCompareTray() {
    const bar = document.getElementById('mkt-compare-bar');
    const txt = document.getElementById('mkt-compare-count-text');
    if (!bar) return;
    if (MarketState.compareIds.length === 0) {
        bar.classList.add('hidden');
    } else {
        bar.classList.remove('hidden');
        if (txt) txt.textContent = `${MarketState.compareIds.length}/3 products selected for comparison`;
    }
}

async function openCompareModal() {
    if (MarketState.compareIds.length < 2) {
        showToast('Select at least 2 products to compare.', 'info');
        return;
    }
    const modal = document.getElementById('mkt-compare-modal');
    const body = document.getElementById('mkt-compare-body');
    if (!modal || !body) return;

    modal.classList.remove('hidden');
    body.innerHTML = `<p class="text-xs text-center py-8">Loading comparison matrix...</p>`;

    const res = await window.AgriMitraAPI.marketplace.compare(MarketState.compareIds);
    if (!res?.success || !res.products?.length) {
        body.innerHTML = `<p class="text-xs text-error text-center py-8">Unable to compare selected products.</p>`;
        return;
    }
    const prods = res.products;
    const rows = [
        { label: 'Brand', fn: p => p.brand },
        { label: 'Price', fn: p => `₹${Number(p.price).toLocaleString('en-IN')}` },
        { label: 'Package Size', fn: p => p.packageSize },
        { label: 'Suitable Crops', fn: p => (p.suitableCrops || []).join(', ') || '-' },
        { label: 'Seller', fn: p => p.seller?.businessName || '-' },
        { label: 'Rating', fn: p => `⭐ ${Number(p.rating || 0).toFixed(1)} (${p.reviewsCount || 0})` },
        { label: 'Availability', fn: p => p.stock > 0 ? `In Stock (${p.stock})` : 'Out of Stock' },
        { label: 'Specifications', fn: p => Object.entries(p.specifications || {}).map(([k, v]) => `${k}: ${v}`).join(' • ') || '-' },
    ];

    body.innerHTML = `
        <table class="w-full text-left border-collapse text-xs">
            <thead>
                <tr class="border-b border-surface-variant">
                    <th class="p-2.5 text-on-surface-variant font-bold">Attribute</th>
                    ${prods.map(p => `<th class="p-2.5 text-primary font-extrabold min-w-[140px]">${p.name}</th>`).join('')}
                </tr>
            </thead>
            <tbody>
                ${rows.map(r => {
                    const vals = prods.map(r.fn);
                    const differs = new Set(vals).size > 1;
                    return `
                        <tr class="border-b border-surface-variant/40 ${differs ? 'bg-secondary-container/15' : ''}">
                            <td class="p-2.5 font-bold text-primary">${r.label} ${differs ? '<span class="text-[9px] text-secondary">●</span>' : ''}</td>
                            ${vals.map(v => `<td class="p-2.5 text-on-surface-variant font-medium">${v}</td>`).join('')}
                        </tr>
                    `;
                }).join('')}
            </tbody>
        </table>
    `;
}

// ==========================================
// 5C. CART, WISHLIST, CHECKOUT & ORDERS
// ==========================================
async function addToCart(productId) {
    if (isUserAuthenticated() && window.AgriMitraAPI?.marketplace) {
        const res = await window.AgriMitraAPI.marketplace.addToCart(productId, 1);
        if (res?.success) {
            MarketState.serverCart = res.cart;
            updateCartBadge();
            showToast('Added to your cart!', 'shopping_cart');
            return;
        } else if (res?.message) {
            showToast(res.message, 'warning');
            return;
        }
    }
    // Guest local fallback
    const prod = MarketState.products.find(p => (p._id || p.sku) === productId || p.sku === productId)
        || (window.AGRIMITRA_DATA.marketplaceProducts || []).find(p => p.id === productId);
    if (!prod) return;
    const maxStock = typeof prod.stock === 'number' ? prod.stock : 20;
    const existing = AppState.cart.find(i => (i._id || i.sku || i.id) === (prod._id || prod.sku || prod.id));
    if (existing) {
        if (existing.quantity + 1 > maxStock) {
            showToast(`Only ${maxStock} unit(s) available in stock.`, 'warning');
            return;
        }
        existing.quantity += 1;
    } else {
        AppState.cart.push({ ...prod, id: prod._id || prod.sku || prod.id, quantity: 1 });
    }
    saveState();
    updateCartBadge();
    showToast(`${prod.name} added to cart!`, 'shopping_cart');
}

function getActiveCartSummary() {
    if (isUserAuthenticated() && MarketState.serverCart) {
        return MarketState.serverCart;
    }
    let subtotal = 0;
    let discountTotal = 0;
    const items = AppState.cart.map(it => {
        const unitPrice = Number(it.price) || 0;
        const orig = Number(it.originalPrice) > unitPrice ? Number(it.originalPrice) : unitPrice;
        subtotal += unitPrice * it.quantity;
        discountTotal += (orig - unitPrice) * it.quantity;
        return {
            productId: it._id || it.sku || it.id,
            name: it.name,
            image: (it.images && it.images[0]) || it.image || '',
            unitPrice,
            quantity: it.quantity,
            stock: typeof it.stock === 'number' ? it.stock : 20,
            lineTotal: unitPrice * it.quantity,
        };
    });
    const deliveryCharge = subtotal === 0 || subtotal >= 999 ? 0 : 79;
    return {
        items,
        itemCount: items.reduce((s, i) => s + i.quantity, 0),
        subtotal,
        discountTotal,
        deliveryCharge,
        finalAmount: subtotal + deliveryCharge,
    };
}

function updateCartBadge() {
    const count = getActiveCartSummary().itemCount || 0;
    ['header-cart-badge', 'mkt-cart-badge'].forEach(id => {
        const badge = document.getElementById(id);
        if (badge) {
            badge.textContent = count;
            badge.style.display = count > 0 ? 'flex' : 'none';
        }
    });
}

function updateWishlistBadge() {
    const badge = document.getElementById('mkt-wishlist-badge');
    const count = MarketState.wishlistProducts.length;
    if (badge) {
        badge.textContent = count;
        badge.style.display = count > 0 ? 'flex' : 'none';
    }
}

async function toggleWishlistItem(productId) {
    if (!isUserAuthenticated()) {
        showToast('Please log in to sync your wishlist with your AgriMitra account.', 'info');
        return;
    }
    const res = await window.AgriMitraAPI.marketplace.toggleWishlist(productId);
    if (res?.success) {
        MarketState.wishlistProducts = res.products || [];
        updateWishlistBadge();
        showToast(res.added ? 'Saved to wishlist!' : 'Removed from wishlist.', 'favorite');
        loadMarketplaceCatalog();
    }
}

async function openWishlistModal() {
    const modal = document.getElementById('mkt-wishlist-modal');
    const body = document.getElementById('mkt-wishlist-body');
    if (!modal || !body) return;
    modal.classList.remove('hidden');

    if (!isUserAuthenticated()) {
        body.innerHTML = `<p class="text-xs text-on-surface-variant text-center py-8">Log in with your mobile number to view and sync your saved wishlist.</p>`;
        return;
    }
    const res = await window.AgriMitraAPI.marketplace.getWishlist();
    MarketState.wishlistProducts = res?.products || [];
    updateWishlistBadge();

    if (!MarketState.wishlistProducts.length) {
        body.innerHTML = `<p class="text-xs text-on-surface-variant text-center py-8">Your wishlist is empty. Tap the heart icon on any product to save it.</p>`;
        return;
    }
    body.innerHTML = MarketState.wishlistProducts.map(p => {
        const pid = p._id || p.sku;
        return `
            <div class="p-3 bg-surface rounded-2xl border border-surface-variant flex items-center justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0">
                    <img src="${(p.images && p.images[0]) || ''}" class="w-12 h-12 rounded-xl object-cover shrink-0"/>
                    <div class="min-w-0">
                        <h4 class="text-xs sm:text-sm font-bold text-primary truncate">${p.name}</h4>
                        <span class="text-xs font-extrabold text-secondary">₹${Number(p.price).toLocaleString('en-IN')}</span>
                    </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                    <button type="button" class="mkt-wl-move px-3 py-1.5 rounded-xl bg-primary text-on-primary text-[11px] font-bold" data-id="${pid}">Move to Cart</button>
                    <button type="button" class="mkt-wl-rem p-1.5 rounded-xl bg-surface-variant text-error" data-id="${pid}"><span class="material-symbols-outlined text-[16px]">delete</span></button>
                </div>
            </div>
        `;
    }).join('');

    body.querySelectorAll('.mkt-wl-move').forEach(btn => {
        btn.onclick = async () => {
            const mv = await window.AgriMitraAPI.marketplace.moveWishlistToCart(btn.getAttribute('data-id'));
            if (mv?.success) {
                MarketState.serverCart = mv.cart;
                MarketState.wishlistProducts = mv.wishlist || [];
                updateCartBadge();
                updateWishlistBadge();
                openWishlistModal();
                showToast('Moved to cart!', 'shopping_cart');
            } else {
                showToast(mv?.message || 'Could not move to cart', 'error');
            }
        };
    });
    body.querySelectorAll('.mkt-wl-rem').forEach(btn => {
        btn.onclick = async () => {
            await toggleWishlistItem(btn.getAttribute('data-id'));
            openWishlistModal();
        };
    });
}

async function renderCartDrawer() {
    const list = document.getElementById('cart-items-list');
    const subtotalEl = document.getElementById('cart-subtotal-text');
    const discountEl = document.getElementById('cart-discount-text');
    const deliveryEl = document.getElementById('cart-delivery-text');
    const totalEl = document.getElementById('cart-total-text');
    const checkoutBtn = document.getElementById('cart-checkout-btn');
    if (!list) return;

    if (isUserAuthenticated() && window.AgriMitraAPI?.marketplace) {
        const res = await window.AgriMitraAPI.marketplace.getCart();
        if (res?.success) MarketState.serverCart = res.cart;
    }

    const summary = getActiveCartSummary();
    if (!summary.items.length) {
        list.innerHTML = `
            <div class="flex flex-col items-center justify-center py-12 text-center text-on-surface-variant">
                <span class="material-symbols-outlined text-[48px] text-surface-dim mb-2">shopping_bag</span>
                <p class="font-body-md">Your cart is empty.</p>
            </div>
        `;
        if (subtotalEl) subtotalEl.textContent = '₹0';
        if (discountEl) discountEl.textContent = '-₹0';
        if (deliveryEl) deliveryEl.textContent = '₹0';
        if (totalEl) totalEl.textContent = '₹0';
        if (checkoutBtn) checkoutBtn.disabled = true;
        return;
    }

    list.innerHTML = summary.items.map(item => `
        <div class="flex items-center justify-between p-3 bg-surface rounded-xl border border-surface-variant gap-2">
            <div class="flex items-center gap-3 min-w-0">
                <img src="${item.image}" class="w-12 h-12 rounded-lg object-cover shrink-0" alt="${item.name}">
                <div class="min-w-0">
                    <h4 class="text-xs sm:text-sm font-bold text-primary leading-tight truncate">${item.name}</h4>
                    <span class="text-xs text-secondary font-bold">₹${item.unitPrice.toLocaleString('en-IN')} × ${item.quantity} = ₹${item.lineTotal.toLocaleString('en-IN')}</span>
                </div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
                <button class="w-7 h-7 rounded-full bg-surface-variant flex items-center justify-center font-bold text-primary cart-qty-dec" data-id="${item.productId}" data-qty="${item.quantity}">-</button>
                <span class="text-xs font-bold w-4 text-center">${item.quantity}</span>
                <button class="w-7 h-7 rounded-full bg-surface-variant flex items-center justify-center font-bold text-primary cart-qty-inc" data-id="${item.productId}" data-qty="${item.quantity}">+</button>
                <button class="w-7 h-7 rounded-full bg-error-container/40 flex items-center justify-center text-error cart-item-del" data-id="${item.productId}"><span class="material-symbols-outlined text-[14px]">delete</span></button>
            </div>
        </div>
    `).join('');

    const updateQty = async (pid, nextQty) => {
        if (isUserAuthenticated()) {
            const res = nextQty <= 0
                ? await window.AgriMitraAPI.marketplace.removeCartItem(pid)
                : await window.AgriMitraAPI.marketplace.updateCartItem(pid, nextQty);
            if (!res?.success) {
                showToast(res?.message || 'Could not update cart', 'warning');
                return;
            }
            MarketState.serverCart = res.cart;
        } else {
            const it = AppState.cart.find(i => (i._id || i.sku || i.id) === pid);
            if (!it) return;
            if (nextQty <= 0) AppState.cart = AppState.cart.filter(i => (i._id || i.sku || i.id) !== pid);
            else it.quantity = nextQty;
            saveState();
        }
        updateCartBadge();
        renderCartDrawer();
    };

    list.querySelectorAll('.cart-qty-dec').forEach(b => { b.onclick = () => updateQty(b.getAttribute('data-id'), Number(b.getAttribute('data-qty')) - 1); });
    list.querySelectorAll('.cart-qty-inc').forEach(b => { b.onclick = () => updateQty(b.getAttribute('data-id'), Number(b.getAttribute('data-qty')) + 1); });
    list.querySelectorAll('.cart-item-del').forEach(b => { b.onclick = () => updateQty(b.getAttribute('data-id'), 0); });

    if (subtotalEl) subtotalEl.textContent = `₹${summary.subtotal.toLocaleString('en-IN')}`;
    if (discountEl) discountEl.textContent = `-₹${summary.discountTotal.toLocaleString('en-IN')}`;
    if (deliveryEl) deliveryEl.textContent = summary.deliveryCharge === 0 ? 'FREE' : `₹${summary.deliveryCharge}`;
    if (totalEl) totalEl.textContent = `₹${summary.finalAmount.toLocaleString('en-IN')}`;
    if (checkoutBtn) {
        checkoutBtn.disabled = false;
        checkoutBtn.onclick = () => openCheckoutModal();
    }
}

function openCheckoutModal() {
    if (!isUserAuthenticated()) {
        showToast('Please log in to place an order.', 'lock');
        navigateTo('onboarding-auth');
        return;
    }
    const modal = document.getElementById('checkout-modal');
    if (!modal) return;
    const summary = getActiveCartSummary();

    // Prefill user profile address fields
    const p = AppState.profile || {};
    const areaParts = String(p.area || p.location || '').split(',').map(s => s.trim()).filter(Boolean);
    const setVal = (id, v) => { const el = document.getElementById(id); if (el && !el.value && v) el.value = v; };
    setVal('chk-name', p.name);
    setVal('chk-mobile', p.mobile);
    setVal('chk-village', areaParts[0] || p.area);
    setVal('chk-district', areaParts[0] || p.area);
    setVal('chk-state', areaParts[1] || 'Andhra Pradesh');
    setVal('chk-pincode', p.pincode);

    const summaryBox = document.getElementById('chk-order-summary');
    if (summaryBox) {
        summaryBox.innerHTML = `
            <div class="font-bold text-primary pb-1 border-b border-surface-variant">Order Summary (${summary.itemCount} items)</div>
            ${summary.items.map(i => `<div class="flex justify-between"><span>${i.name} × ${i.quantity}</span><span class="font-bold">₹${i.lineTotal.toLocaleString('en-IN')}</span></div>`).join('')}
            <div class="flex justify-between text-secondary font-semibold pt-1 border-t border-surface-variant"><span>Discounts Saved</span><span>-₹${summary.discountTotal.toLocaleString('en-IN')}</span></div>
            <div class="flex justify-between"><span>Delivery</span><span>${summary.deliveryCharge === 0 ? 'FREE' : `₹${summary.deliveryCharge}`}</span></div>
        `;
    }
    document.getElementById('checkout-modal-amount').textContent = `₹${summary.finalAmount.toLocaleString('en-IN')}`;
    modal.classList.remove('hidden');

    const upiBox = document.getElementById('chk-upi-box');
    document.querySelectorAll('input[name="payment-method"]').forEach(r => {
        r.onchange = () => {
            if (upiBox) upiBox.classList.toggle('hidden', r.value !== 'UPI');
        };
    });

    document.getElementById('checkout-cancel-btn').onclick = () => modal.classList.add('hidden');
    document.getElementById('checkout-confirm-btn').onclick = async () => {
        const shippingAddress = {
            customerName: document.getElementById('chk-name')?.value?.trim() || '',
            mobile: document.getElementById('chk-mobile')?.value?.trim() || '',
            fullAddress: document.getElementById('chk-address')?.value?.trim() || '',
            village: document.getElementById('chk-village')?.value?.trim() || '',
            district: document.getElementById('chk-district')?.value?.trim() || '',
            state: document.getElementById('chk-state')?.value?.trim() || '',
            pinCode: document.getElementById('chk-pincode')?.value?.trim() || '',
        };
        const checks = [
            ['chk-name', shippingAddress.customerName, 'Customer name'],
            ['chk-mobile', shippingAddress.mobile, 'Mobile number'],
            ['chk-address', shippingAddress.fullAddress, 'Full address'],
            ['chk-village', shippingAddress.village, 'Village / town'],
            ['chk-district', shippingAddress.district, 'District'],
            ['chk-state', shippingAddress.state, 'State'],
        ];
        for (const [elId, val, label] of checks) {
            if (val.length < 2) {
                showToast(`Please enter your ${label}.`, 'error');
                document.getElementById(elId)?.focus();
                return;
            }
        }
        if (!/^\d{6}$/.test(shippingAddress.pinCode)) {
            showToast('Please enter a valid 6-digit PIN code.', 'error');
            document.getElementById('chk-pincode')?.focus();
            return;
        }
        const paymentMethod = document.querySelector('input[name="payment-method"]:checked')?.value || 'COD';
        let paymentDetails = {};

        if (paymentMethod === 'UPI') {
            paymentDetails.upiRef = document.getElementById('chk-upi-ref')?.value?.trim() || '';
            if (paymentDetails.upiRef.length < 6) {
                showToast('Please enter a valid UPI Transaction Reference (min 6 chars).', 'error');
                document.getElementById('chk-upi-ref')?.focus();
                return;
            }
        } else if (paymentMethod === 'RAZORPAY') {
            const rzpInit = await window.AgriMitraAPI.marketplace.createRazorpayOrder();
            if (!rzpInit?.success) {
                showToast(rzpInit?.message || 'Could not initiate Razorpay test order', 'error');
                return;
            }
            paymentDetails = {
                razorpayOrderId: rzpInit.razorpayOrderId,
                razorpayPaymentId: `pay_test_${Date.now()}`,
            };
        }

        const orderRes = await window.AgriMitraAPI.marketplace.placeOrder({
            shippingAddress,
            paymentMethod,
            paymentDetails,
        });
        if (!orderRes?.success) {
            showToast(orderRes?.message || 'Order placement failed', 'error');
            return;
        }

        MarketState.serverCart = { items: [], itemCount: 0, subtotal: 0, discountTotal: 0, deliveryCharge: 0, finalAmount: 0 };
        updateCartBadge();
        modal.classList.add('hidden');
        const cartDrawerEl = document.getElementById('cart-drawer');
        if (cartDrawerEl) {
            cartDrawerEl.querySelector('.drawer-slide')?.classList.add('translate-x-full');
            cartDrawerEl.classList.add('hidden');
        }
        showToast(`Order ${orderRes.order.orderNumber} placed!`, 'check_circle');
        loadMarketplaceCatalog();
        openOrdersModal();
    };
}

async function openOrdersModal() {
    const modal = document.getElementById('mkt-orders-modal');
    const body = document.getElementById('mkt-orders-body');
    if (!modal || !body) return;
    modal.classList.remove('hidden');

    if (!isUserAuthenticated()) {
        body.innerHTML = `<p class="text-xs text-on-surface-variant text-center py-8">Please log in to view your orders and live 7-stage tracking.</p>`;
        return;
    }

    const res = await window.AgriMitraAPI.marketplace.getOrders();
    const orders = res?.orders || [];
    const stages = res?.stages || ['Order Placed', 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered'];

    if (!orders.length) {
        body.innerHTML = `<p class="text-xs text-on-surface-variant text-center py-8">You have not placed any AgriMarketplace orders yet.</p>`;
        return;
    }

    body.innerHTML = orders.map(ord => {
        const activeIdx = stages.indexOf(ord.status);
        const canCancel = !['Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'].includes(ord.status);
        const addr = ord.shippingAddress || {};
        return `
            <div class="p-4 bg-surface rounded-2xl border border-surface-variant space-y-3 text-xs">
                <div class="flex flex-wrap items-center justify-between gap-2 border-b border-surface-variant pb-2">
                    <div>
                        <span class="font-extrabold text-primary text-sm">${ord.orderNumber}</span>
                        <span class="text-on-surface-variant ml-2">${new Date(ord.createdAt).toLocaleDateString()}</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <span class="px-2.5 py-0.5 rounded-full font-bold ${ord.paymentStatus === 'PAID' ? 'bg-secondary-container text-on-secondary-container' : 'bg-surface-variant text-primary'}">${ord.paymentMethod} • ${ord.paymentStatus}</span>
                        <span class="px-2.5 py-0.5 rounded-full font-bold ${ord.status === 'Cancelled' ? 'bg-error-container text-on-error-container' : 'bg-primary text-on-primary'}">${ord.status}</span>
                    </div>
                </div>

                <div class="space-y-1">
                    ${(ord.items || []).map(i => `<div class="flex justify-between"><span>${i.name} (${i.packageSize}) × ${i.quantity}</span><span class="font-bold">₹${Number(i.lineTotal).toLocaleString('en-IN')}</span></div>`).join('')}
                    <div class="flex justify-between font-extrabold text-primary pt-1 border-t border-surface-variant/60">
                        <span>Total Paid / Payable</span>
                        <span>₹${Number(ord.totalAmount).toLocaleString('en-IN')}</span>
                    </div>
                </div>

                <p class="text-[11px] text-on-surface-variant"><strong>Deliver to:</strong> ${addr.customerName}, ${addr.fullAddress}, ${addr.village}, ${addr.district}, ${addr.state} - ${addr.pinCode} (${addr.mobile})</p>

                ${ord.status !== 'Cancelled' ? `
                <div class="overflow-x-auto pb-1">
                    <div class="flex items-center gap-1 min-w-[540px]">
                        ${stages.map((st, idx) => `
                            <div class="flex-1 text-center">
                                <div class="h-1.5 rounded-full ${idx <= activeIdx ? 'bg-secondary' : 'bg-surface-variant'} mb-1"></div>
                                <span class="text-[9px] font-bold ${idx <= activeIdx ? 'text-primary' : 'text-on-surface-variant'}">${st}</span>
                            </div>
                        `).join('')}
                    </div>
                </div>` : ''}

                <div class="flex justify-end gap-2 pt-1">
                    ${canCancel ? `<button type="button" class="mkt-ord-cancel px-3 py-1.5 rounded-xl bg-error-container text-on-error-container font-bold" data-id="${ord._id}">Cancel Order</button>` : ''}
                    <button type="button" class="mkt-ord-reorder px-3 py-1.5 rounded-xl bg-primary text-on-primary font-bold" data-id="${ord._id}">Reorder</button>
                </div>
            </div>
        `;
    }).join('');

    body.querySelectorAll('.mkt-ord-cancel').forEach(btn => {
        btn.onclick = async () => {
            const cRes = await window.AgriMitraAPI.marketplace.cancelOrder(btn.getAttribute('data-id'));
            if (cRes?.success) {
                showToast('Order cancelled & stock restored.', 'info');
                openOrdersModal();
                loadMarketplaceCatalog();
            } else {
                showToast(cRes?.message || 'Cannot cancel order', 'error');
            }
        };
    });
    body.querySelectorAll('.mkt-ord-reorder').forEach(btn => {
        btn.onclick = async () => {
            const rRes = await window.AgriMitraAPI.marketplace.reorder(btn.getAttribute('data-id'));
            if (rRes?.success) {
                MarketState.serverCart = rRes.cart;
                updateCartBadge();
                modal.classList.add('hidden');
                showToast(`${rRes.addedCount} item(s) added back to cart!`, 'shopping_cart');
            }
        };
    });
}

async function runMarketplaceAssistant(presetQuery = null) {
    const input = document.getElementById('mkt-assistant-input');
    const resultsEl = document.getElementById('mkt-assistant-results');
    const q = (presetQuery || input?.value || '').trim();
    if (!q || !resultsEl) return;

    resultsEl.innerHTML = `<p class="text-xs text-center py-6 font-bold text-primary">Searching verified AgriMarketplace catalog...</p>`;
    const res = await window.AgriMitraAPI.marketplace.assistant(q);
    if (!res?.success) {
        resultsEl.innerHTML = `<p class="text-xs text-error text-center py-6">Assistant unavailable right now.</p>`;
        return;
    }
    const prods = res.products || [];
    resultsEl.innerHTML = `
        <div class="p-3 rounded-2xl bg-secondary-container/30 border border-secondary/30 text-xs font-semibold text-primary">${res.reply}</div>
        ${prods.length ? `<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">${prods.map(p => buildProductCardHtml(p, true)).join('')}</div>` : ''}
    `;
    bindProductGridEvents(resultsEl);
    if (res.compareSuggested && prods.length >= 2) {
        MarketState.compareIds = prods.slice(0, 3).map(p => p._id || p.sku);
        updateCompareTray();
    }
}

// ==========================================
