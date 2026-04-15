// ===== STATE =====
let currentUser = null;
let authToken = localStorage.getItem('token');
let groups = [];

const API = '';
const AVATAR_COLORS = [
    '#D4A843', '#E8B960', '#C9955A', '#A67C52',
    '#8B6F47', '#D4976A', '#C4A882', '#B8860B',
    '#DAA520', '#CD853F', '#DEB887', '#F4A460'
];

const categoryLabels = { aile: 'Aile', arkadas: 'Arkadaş', is: 'İş', mahalle: 'Mahalle' };
const dayLabels = {
    pazartesi: 'Pazartesi', sali: 'Salı', carsamba: 'Çarşamba',
    persembe: 'Perşembe', cuma: 'Cuma', cumartesi: 'Cumartesi', pazar: 'Pazar'
};

// ===== HELPERS =====
function getInitials(name) {
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
}

function getAvatarColor(name) {
    let hash = 0;
    for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
    return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

async function apiFetch(url, options = {}) {
    if (authToken) {
        options.headers = { ...options.headers, 'Authorization': `Bearer ${authToken}` };
    }
    if (options.body && typeof options.body === 'object') {
        options.headers = { ...options.headers, 'Content-Type': 'application/json' };
        options.body = JSON.stringify(options.body);
    }
    const res = await fetch(API + url, options);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Bir hata oluştu');
    return data;
}

// ===== NAVIGATION =====
function showPage(pageId) {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    const page = document.getElementById('page-' + pageId);
    if (page) {
        page.classList.add('active');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (pageId === 'groups') loadGroups();
}

function toggleMobileMenu() {
    document.getElementById('mobileNav').classList.toggle('active');
}

// ===== MODAL =====
function showModal(id) { document.getElementById(id).classList.add('active'); }
function closeModal(id) { document.getElementById(id).classList.remove('active'); }

function switchTab(tab) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    if (tab === 'login') {
        document.querySelectorAll('.tab-btn')[0].classList.add('active');
        document.getElementById('loginForm').classList.add('active');
    } else {
        document.querySelectorAll('.tab-btn')[1].classList.add('active');
        document.getElementById('registerForm').classList.add('active');
    }
}

// ===== AUTH =====
async function handleLogin(e) {
    e.preventDefault();
    try {
        const email = document.getElementById('loginEmail').value;
        const password = document.getElementById('loginPass').value;
        const data = await apiFetch('/api/login', { method: 'POST', body: { email, password } });
        authToken = data.token;
        currentUser = data.user;
        localStorage.setItem('token', authToken);
        updateNavUser();
        closeModal('loginModal');
        showToast('Hoş geldiniz, ' + currentUser.name + '!', 'success');
    } catch (err) {
        showToast(err.message, 'error');
    }
}

async function handleRegister(e) {
    e.preventDefault();
    try {
        const name = document.getElementById('regName').value;
        const email = document.getElementById('regEmail').value;
        const password = document.getElementById('regPass').value;
        const data = await apiFetch('/api/register', { method: 'POST', body: { name, email, password } });
        authToken = data.token;
        currentUser = data.user;
        localStorage.setItem('token', authToken);
        updateNavUser();
        closeModal('loginModal');
        showToast('Kayıt başarılı! Hoş geldiniz ' + name, 'success');
    } catch (err) {
        showToast(err.message, 'error');
    }
}

function updateNavUser() {
    const navUser = document.getElementById('navUser');
    if (currentUser) {
        navUser.innerHTML = `
            <div style="display:flex;align-items:center;gap:10px;">
                <div style="width:36px;height:36px;border-radius:50%;background:var(--gold);display:flex;align-items:center;justify-content:center;color:#1a1a1a;font-weight:700;font-size:0.85rem;">
                    ${getInitials(currentUser.name)}
                </div>
                <span style="color:var(--text-secondary);font-size:0.9rem;">${currentUser.name}</span>
                <button class="btn btn-sm btn-outline" onclick="logout()">Çıkış</button>
            </div>`;
    } else {
        navUser.innerHTML = `<button class="btn btn-outline" onclick="showModal('loginModal')">Giriş Yap</button>`;
    }
}

function logout() {
    currentUser = null;
    authToken = null;
    localStorage.removeItem('token');
    updateNavUser();
    showToast('Çıkış yapıldı', 'info');
}

// ===== LOAD & RENDER GROUPS =====
async function loadGroups() {
    try {
        const search = document.getElementById('searchGroups').value;
        const category = document.getElementById('filterCategory').value;
        let url = '/api/groups?';
        if (search) url += `search=${encodeURIComponent(search)}&`;
        if (category) url += `category=${encodeURIComponent(category)}&`;
        groups = await apiFetch(url);
        renderGroups();
    } catch (err) {
        showToast('Gruplar yüklenemedi', 'error');
    }
}

function renderGroups() {
    const grid = document.getElementById('groupsGrid');
    grid.innerHTML = groups.map(g => {
        const memberAvatars = g.members.slice(0, 4).map(m =>
            `<div class="member-avatar" style="background:${getAvatarColor(m.name)}">${getInitials(m.name)}</div>`
        ).join('');
        const remaining = g.members.length > 4 ? `<span class="member-count">+${g.members.length - 4}</span>` : '';
        const spots = g.max_members - g.member_count;

        return `
            <div class="group-card" onclick="showGroupDetail(${g.id})">
                <div class="group-card-header">
                    <div class="group-card-title">${g.name}</div>
                    <span class="group-badge">${categoryLabels[g.category] || g.category}</span>
                </div>
                <div class="group-card-info">
                    <div class="group-info-row">
                        <span class="info-icon">&#128176;</span>
                        <span>${g.amount} gram altın / ay</span>
                    </div>
                    <div class="group-info-row">
                        <span class="info-icon">&#128197;</span>
                        <span>Her ${dayLabels[g.day] || g.day}</span>
                    </div>
                    <div class="group-info-row">
                        <span class="info-icon">&#128101;</span>
                        <span>${g.member_count}/${g.max_members} üye ${spots > 0 ? `(${spots} yer var)` : '(Dolu)'}</span>
                    </div>
                </div>
                <div class="group-card-footer">
                    <div class="group-members">${memberAvatars}${remaining}</div>
                    ${spots > 0
                        ? `<button class="btn btn-gold btn-sm" onclick="event.stopPropagation(); joinGroup(${g.id})">Katıl</button>`
                        : `<span style="color:var(--text-muted);font-size:0.82rem;">Grup Dolu</span>`}
                </div>
            </div>`;
    }).join('');

    if (groups.length === 0) {
        grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:60px 20px;color:var(--text-muted);">
            <div style="font-size:3rem;margin-bottom:16px;">&#128270;</div>
            <p>Aramanızla eşleşen grup bulunamadı.</p></div>`;
    }
}

function filterGroups() { loadGroups(); }

// ===== JOIN GROUP =====
async function joinGroup(id) {
    if (!currentUser) {
        showModal('loginModal');
        showToast('Gruba katılmak için giriş yapın', 'info');
        return;
    }
    try {
        await apiFetch(`/api/groups/${id}/join`, { method: 'POST' });
        showToast('Gruba katıldınız!', 'success');
        loadGroups();
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// ===== GROUP DETAIL =====
async function showGroupDetail(id) {
    try {
        const group = await apiFetch(`/api/groups/${id}`);
        const detail = document.getElementById('groupDetail');
        const currentMember = group.members.find(m => m.status === 'current');
        const doneCount = group.members.filter(m => m.status === 'done').length;
        const progress = group.members.length > 0 ? Math.round((doneCount / group.members.length) * 100) : 0;
        const spots = group.max_members - group.members.length;
        const isMember = currentUser && group.members.some(m => m.user_id === currentUser.id);

        detail.innerHTML = `
            <div class="detail-hero">
                <div class="detail-hero-inner">
                    <div class="detail-back" onclick="showPage('groups')">&#8592; Gruplara Dön</div>
                    <h2 class="detail-title">${group.name}</h2>
                    <div class="detail-meta">
                        <span>&#128176; ${group.amount} gram altın / ay</span>
                        <span>&#128197; Her ${dayLabels[group.day] || group.day}</span>
                        <span>&#128101; ${group.members.length}/${group.max_members} üye</span>
                        <span>&#127991; ${categoryLabels[group.category]}</span>
                    </div>
                    <p style="color:var(--text-secondary);margin-bottom:20px;">${group.description}</p>
                    <div style="display:flex;gap:12px;flex-wrap:wrap;">
                        ${!isMember && spots > 0
                            ? `<button class="btn btn-gold" onclick="joinGroup(${group.id}); setTimeout(()=>showGroupDetail(${group.id}),500)">Gruba Katıl (${spots} yer var)</button>`
                            : spots <= 0 ? `<span class="group-badge" style="font-size:0.9rem;padding:8px 20px;">Grup Dolu</span>` : ''}
                        ${isMember ? `<span class="group-badge status-done" style="font-size:0.9rem;padding:8px 20px;">&#10003; Üyesiniz</span>` : ''}
                    </div>
                </div>
            </div>
            <div class="detail-body">
                <div class="detail-section">
                    <h3>&#127942; Tur Durumu</h3>
                    <div class="progress-container">
                        <div class="progress-bar-wrapper">
                            <div class="progress-bar-fill" style="width:${progress}%"></div>
                        </div>
                        <div class="progress-label">
                            <span>Tur ${doneCount + 1} / ${group.members.length}</span>
                            <span>%${progress} tamamlandı</span>
                        </div>
                    </div>
                    ${currentMember ? `
                        <div style="background:rgba(212,168,67,0.08);border:1px solid rgba(212,168,67,0.2);border-radius:var(--radius-sm);padding:16px;text-align:center;">
                            <span style="color:var(--text-secondary);font-size:0.9rem;">Bu ay sıra:</span>
                            <div style="font-size:1.3rem;font-weight:700;color:var(--gold);margin-top:4px;">&#9733; ${currentMember.name}</div>
                        </div>` : ''}
                </div>
                <div class="detail-section">
                    <h3>&#128101; Üyeler (${group.members.length})</h3>
                    <div class="members-list">
                        ${group.members.map((m, i) => `
                            <div class="member-row">
                                <div class="member-row-left">
                                    <div class="member-row-avatar" style="background:${getAvatarColor(m.name)}">${getInitials(m.name)}</div>
                                    <div class="member-row-info">
                                        <span class="member-row-name">${m.name}</span>
                                        <span class="member-row-role">${m.role} &middot; Sıra: ${m.turn_order}</span>
                                    </div>
                                </div>
                                <span class="member-row-status status-${m.status}">
                                    ${m.status === 'done' ? '&#10003; Aldı' : m.status === 'current' ? '&#9733; Sırası' : '&#8987; Bekliyor'}
                                </span>
                            </div>`).join('')}
                    </div>
                </div>
            </div>`;
        showPage('detail');
    } catch (err) {
        showToast('Grup detayı yüklenemedi', 'error');
    }
}

// ===== CREATE GROUP =====
async function createGroup(e) {
    e.preventDefault();
    if (!currentUser) {
        showModal('loginModal');
        showToast('Grup oluşturmak için giriş yapın', 'info');
        return;
    }
    try {
        const group = await apiFetch('/api/groups', {
            method: 'POST',
            body: {
                name: document.getElementById('groupName').value,
                category: document.getElementById('groupCategory').value,
                max_members: parseInt(document.getElementById('groupMax').value),
                amount: parseFloat(document.getElementById('groupAmount').value),
                day: document.getElementById('groupDay').value,
                description: document.getElementById('groupDesc').value
            }
        });
        showToast(`"${group.name}" grubu oluşturuldu!`, 'success');
        document.getElementById('createGroupForm').reset();
        showGroupDetail(group.id);
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// ===== TOAST =====
function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    const icons = { success: '&#10003;', error: '&#10007;', info: '&#9733;' };
    toast.innerHTML = `<span>${icons[type] || icons.info}</span> ${message}`;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
}

// ===== STATS ANIMATION =====
async function loadStats() {
    try {
        const stats = await apiFetch('/api/stats');
        document.querySelectorAll('.stat-number[data-target]').forEach(el => {
            const key = el.getAttribute('data-target');
            const map = { groups: stats.groups, users: stats.users, turns: stats.completedTurns };
            const target = map[key] || 0;
            animateCounter(el, target);
        });
    } catch { /* silent */ }
}

function animateCounter(el, target) {
    const increment = target / 60;
    let current = 0;
    const update = () => {
        current += increment;
        if (current < target) {
            el.textContent = Math.ceil(current).toLocaleString('tr-TR');
            requestAnimationFrame(update);
        } else {
            el.textContent = target.toLocaleString('tr-TR');
        }
    };
    update();
}

// ===== OBSERVERS =====
function setupObservers() {
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                if (entry.target.classList.contains('stats-section')) loadStats();
                entry.target.style.opacity = '1';
                entry.target.style.transform = 'translateY(0)';
            }
        });
    }, { threshold: 0.2 });

    document.querySelectorAll('.step-card, .stats-section').forEach(el => {
        el.style.opacity = '0';
        el.style.transform = 'translateY(30px)';
        el.style.transition = 'all 0.6s ease';
        observer.observe(el);
    });
}

// Close modal on outside click
document.addEventListener('click', (e) => {
    if (e.target.classList.contains('modal-overlay')) e.target.classList.remove('active');
});

// ===== INIT =====
async function init() {
    setupObservers();
    if (authToken) {
        try {
            currentUser = await apiFetch('/api/me');
            updateNavUser();
        } catch {
            authToken = null;
            localStorage.removeItem('token');
        }
    }
}

document.addEventListener('DOMContentLoaded', init);
