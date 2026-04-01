let entries = JSON.parse(localStorage.getItem('phueng_luang_data')) || [];
let editingId = null;
const GSHEET_URL = 'https://script.google.com/macros/s/AKfycbyU1ceBdxIcWrLufFnMrCSeyeiAU4WTQaX33S5gLOmufbOgkH7qTqM_NbXhPaxLgdMu/exec';

// EMERGENCY FIX: Automatically clear old Mock Data if detected
if (entries.some(e => e.driver === "นายสมชาย ใจมั่นคง" && e.id < 100)) {
    console.log('Phueng Luang: Old Mock Data detected... Clearing for clean sync.');
    entries = [];
    localStorage.removeItem('phueng_luang_data');
    localStorage.removeItem('phueng_luang_inited');
}

console.log('Phueng Luang: System Initialized');

function saveData() {
    try {
        localStorage.setItem('phueng_luang_data', JSON.stringify(entries));
        updateDashboard();
        renderTable();
        updateDatalist();

        // Auto-refresh the current view if applicable
        const activeNav = document.querySelector('.nav-item.active');
        if (activeNav) {
            const view = activeNav.getAttribute('data-view');
            if (view === 'history') renderHistory();
            if (view === 'reports') renderReports();
        }

        console.log('Phueng Luang: Data Saved & UI Updated');
    } catch (e) {
        console.error('Save failed:', e);
        showToast('เกิดข้อผิดพลาดในการบันทึกข้อมูล');
    }
}

// Constants
const VIEWS = ['dashboard', 'entry', 'history', 'reports'];

// DOM Elements
const deliveryForm = document.getElementById('deliveryForm');
const summaryBody = document.getElementById('summaryBody');
const currentDateEl = document.getElementById('currentDate');
const viewTitle = document.getElementById('viewTitle');
const toast = document.getElementById('toast');

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    updateDashboard();
    renderTable();
    setCurrentDate();
    setupNavigation();
    setupForm();
    setupExport();
    setupClear();
    updateDatalist();
    setupThaiCalendar();

    // Hyper sync from Cloud (Optimized frequency for mobile)
    loadDataFromSheet(true);
    setInterval(() => loadDataFromSheet(true), 30000); 
});

let isSyncing = false;
let isWaitingAfterAction = false; 
let lastDataHash = ""; // Track hash to prevent redundant renders

async function loadDataFromSheet(silent = true) {
    if (!GSHEET_URL || isSyncing || isWaitingAfterAction) {
        if (isWaitingAfterAction) console.log('Phueng Luang: Sync paused (Waiting for cloud update...)');
        return;
    }

    isSyncing = true;
    try {
        const syncUrl = `${GSHEET_URL}?t=${Date.now()}`;
        const response = await fetch(syncUrl, { redirect: 'follow' });
        if (!response.ok) throw new Error('Network response was not ok');
        let cloudData = await response.json();

        if (cloudData && Array.isArray(cloudData)) {
            // FILTER: Remove any rows that don't have a valid driver or date
            cloudData = cloudData.filter(e => e.driver && e.date);

            // Check if data actually changed before updating UI
            const currentDataStr = JSON.stringify(entries);
            const newDataStr = JSON.stringify(cloudData);

            if (currentDataStr !== newDataStr) {
                entries = cloudData;
                localStorage.setItem('phueng_luang_data', JSON.stringify(entries));

                updateDashboard();
                renderTable();

                const activeNav = document.querySelector('.nav-item.active');
                if (activeNav) {
                    const view = activeNav.getAttribute('data-view');
                    if (view === 'history') renderHistory();
                    if (view === 'reports') renderReports();
                }

                if (!silent) showToast('✅ ข้อมูลอัปเดตเป็นปัจจุบันล่าสุดแล้ว!');
            }
        }
    } catch (e) {
        if (!silent) console.warn('Sync failed:', e);
    } finally {
        isSyncing = false;
    }
}

function setCurrentDate() {
    const now = new Date();
    const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    currentDateEl.innerText = now.toLocaleDateString('th-TH', options);
}

// Navigation Logic
function setupNavigation() {
    const navItems = document.querySelectorAll('.nav-item');
    navItems.forEach(item => {
        item.addEventListener('click', () => {
            const viewId = item.getAttribute('data-view');
            switchView(viewId);

            navItems.forEach(i => i.classList.remove('active'));
            item.classList.add('active');

            if (viewId === 'history') renderHistory();
            if (viewId === 'reports') renderReports();
        });
    });

    document.getElementById('searchDriver').addEventListener('input', (e) => {
        renderHistory(e.target.value);
    });
}

function renderHistory(search = '') {
    const historyBody = document.getElementById('historyBody');
    historyBody.innerHTML = '';

    let filtered = entries;
    if (search) {
        filtered = entries.filter(e => e.driver.toLowerCase().includes(search.toLowerCase()) ||
            e.destination.toLowerCase().includes(search.toLowerCase()));
    }

    // Sort by date descending
    filtered.sort((a, b) => new Date(b.date) - new Date(a.date));

    // Group by Date
    let currentDate = null;

    filtered.forEach(entry => {
        if (entry.date !== currentDate) {
            currentDate = entry.date;
            const headerRow = document.createElement('tr');
            headerRow.className = 'date-group-header';
            headerRow.innerHTML = `
                <td colspan="6">
                    <div class="date-header-content">
                        <i data-lucide="calendar-days" style="width:16px; height:16px;"></i>
                        <span>${formatDateFull(entry.date)}</span>
                    </div>
                </td>
            `;
            historyBody.appendChild(headerRow);
        }

        const row = document.createElement('tr');
        row.innerHTML = `
            <td data-label="คนขับ" style="font-weight: 600; color: #0F172A; border-left: 3px solid var(--primary);">${entry.driver}</td>
            <td data-label="ที่หมาย"><span class="badge-loc"><i data-lucide="map-pin" style="width:12px; height:12px;"></i> ${entry.destination}</span></td>
            <td data-label="วันที่" style="color: #475569;">${formatDate(entry.date)}</td>
            <td data-label="แรงงาน"><span class="badge-trips">${entry.trips} รอบ</span></td>
            <td data-label="ช่วงเวลา"><span class="badge-week">สัปดาห์ที่ ${entry.week}</span></td>
            <td style="display: flex; gap: 0.5rem; justify-content: flex-end; border-right: none;">
                <button class="btn-edit-row" onclick="editEntry(${entry.id})" title="แก้ไข">
                    <i data-lucide="edit-3"></i>
                </button>
                <button class="btn-delete-row" onclick="deleteEntry(${entry.id})" title="ลบข้อมูล">
                    <i data-lucide="trash-2"></i>
                </button>
            </td>
        `;
        historyBody.appendChild(row);
    });
    lucide.createIcons();
}

function renderReports() {
    const weeklyReportsGrid = document.getElementById('weeklyReportsGrid');
    weeklyReportsGrid.innerHTML = '';

    if (entries.length === 0) {
        weeklyReportsGrid.innerHTML = '<div style="grid-column: 1/-1; text-align:center; padding: 3rem; color: #94A3B8;">ไม่มีข้อมูลสำหรับสร้างรายงาน</div>';
        return;
    }

    // Grouping by Week (Anchor to Monday's Month to avoid splitting weeks)
    const weeksMap = {};
    entries.forEach(e => {
        const d = new Date(e.date);
        const day = d.getDay() || 7;
        const monday = new Date(d);
        monday.setDate(d.getDate() - day + 1);
        const weekKey = `${monday.getFullYear()}-W${String(e.week).padStart(2, '0')}`;
        if (!weeksMap[weekKey]) weeksMap[weekKey] = { weekNo: e.week, monday, entries: [] };
        weeksMap[weekKey].entries.push(e);
    });

    const months = {};
    Object.values(weeksMap).forEach(w => {
        const mKey = `${w.monday.getFullYear()}-${String(w.monday.getMonth() + 1).padStart(2, '0')}`;
        if (!months[mKey]) months[mKey] = [];
        months[mKey].push(w);
    });

    const monthNames = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];

    Object.keys(months).sort((a, b) => b.localeCompare(a)).forEach(monthKey => {
        const [year, month] = monthKey.split('-');
        const monthHeader = document.createElement('div');
        monthHeader.className = 'month-section-header';
        monthHeader.innerHTML = `<h2>📅 เดือน${monthNames[parseInt(month) - 1]} ${parseInt(year) + 543}</h2>`;
        weeklyReportsGrid.appendChild(monthHeader);

        const gridContainer = document.createElement('div');
        gridContainer.className = 'reports-grid-container';
        weeklyReportsGrid.appendChild(gridContainer);

        const monthWeeks = months[monthKey];
        monthWeeks.sort((a, b) => b.monday - a.monday).forEach(w => {
            const weekEntries = w.entries;
            const week = w.weekNo;
            const totalTrips = weekEntries.reduce((s, e) => s + e.trips, 0);

            // Group by Driver AND Destination
            const driverStats = {};
            weekEntries.forEach(e => {
                if (!driverStats[e.driver]) {
                    driverStats[e.driver] = { total: 0, destinations: {} };
                }
                driverStats[e.driver].total += e.trips;
                driverStats[e.driver].destinations[e.destination] = (driverStats[e.driver].destinations[e.destination] || 0) + e.trips;
            });

            // Calculate date range for the week
            const range = getWeekRangeDisplay(weekEntries[0].date);

            const card = document.createElement('div');
            card.className = 'week-report-card';
            card.innerHTML = `
                <div class="week-title">
                    <i data-lucide="calendar"></i>
                    สัปดาห์ที่ ${week} (${range})
                </div>
                <div class="week-stat-grid">
                    <div class="week-stat-mini">
                        <span>รอบงานรวม:</span>
                        <strong>${totalTrips}</strong>
                    </div>
                    <div class="week-stat-mini">
                        <span>คนขับ:</span>
                        <strong>${Object.keys(driverStats).length}</strong>
                    </div>
                </div>
                <div class="driver-breakdown">
                    <p class="breakdown-label">รายชื่อคนขับ (กดเพื่อดูที่หมาย):</p>
                    ${Object.entries(driverStats).map(([name, stats]) => `
                        <details class="driver-item-detail">
                            <summary>
                                <span class="d-name">${name}</span>
                                <span class="d-count">${stats.total} รอบ <i data-lucide="chevron-down"></i></span>
                            </summary>
                            <div class="destination-list">
                                ${Object.entries(stats.destinations).map(([loc, count]) => `
                                    <div class="dest-item">
                                        <span>🚩 ${loc}</span>
                                        <span>${count} รอบ</span>
                                    </div>
                                `).join('')}
                            </div>
                        </details>
                    `).join('')}
                </div>
            `;
            gridContainer.appendChild(card);
        });
    });
    lucide.createIcons();
}

function getWeekRangeDisplay(dateStr) {
    const d = new Date(dateStr);
    const day = d.getDay() || 7; // Monday = 1, ..., Sunday = 7

    const monday = new Date(d);
    monday.setDate(d.getDate() - day + 1);

    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    const options = { day: 'numeric', month: 'short' };
    return `${monday.toLocaleDateString('th-TH', options)} - ${sunday.toLocaleDateString('th-TH', options)}`;
}

function switchView(viewId) {
    const views = document.querySelectorAll('.view');
    views.forEach(v => v.classList.add('hidden'));

    const target = document.getElementById(viewId + 'View');
    if (target) target.classList.remove('hidden');

    // Update Header
    const titles = {
        'dashboard': 'ภาพรวมระบบ (Overview)',
        'entry': 'บันทึกข้อมูลการวิ่งงาน',
        'history': 'ประวัติการทำงานย้อนหลัง',
        'reports': 'รายงานสรุปรายสัปดาห์'
    };
    viewTitle.innerText = titles[viewId] || 'Phueng Luang';
}

// Form Logic
function setupForm() {
    deliveryForm.addEventListener('submit', (e) => {
        e.preventDefault();

        const entryData = {
            driver: document.getElementById('driverName').value,
            destination: document.getElementById('destination').value,
            date: document.getElementById('deliveryDate').value,
            trips: parseInt(document.getElementById('tripsCount').value),
            week: getWeekNumber(new Date(document.getElementById('deliveryDate').value))
        };

        // Trigger sync freeze (increased to 15s for stability with Google Scripts)
        isWaitingAfterAction = true;
        setTimeout(() => {
            isWaitingAfterAction = false;
            console.log('Phueng Luang: Sync resumed.');
        }, 15000);

        if (editingId) {
            console.log('Phueng Luang: Performing Update for ID:', editingId);
            // Update mode
            const targetId = Number(editingId);
            const index = entries.findIndex(e => Number(e.id) === targetId);

            if (index !== -1) {
                // Preserve the ID while updating other fields
                entries[index] = { ...entries[index], ...entryData, id: targetId };
                syncToGoogleSheet(entries[index], 'EDIT');
                showToast('อัปเดตข้อมูลสำเร็จ! (กำลังส่งไป Cloud)');
            } else {
                console.error('Phueng Luang: Could not find entry with ID to edit:', editingId);
                showToast('❌ เกิดข้อผิดพลาด: ไม่พบข้อมูลที่ต้องการแก้ไข');
            }
            editingId = null;
            document.querySelector('.submit-btn').innerHTML = '<i data-lucide="save"></i> บันทึกและซิงค์ข้อมูล';
        } else {
            // Create mode
            const newEntry = {
                id: Date.now(),
                ...entryData
            };
            entries.unshift(newEntry);
            showToast('บันทึกข้อมูลสำเร็จ!');
            syncToGoogleSheet(newEntry, 'ADD'); // Sync Add
        }

        saveData();
        deliveryForm.reset();

        lucide.createIcons();
        setTimeout(() => switchView('dashboard'), 800);
    });
}

// Data Rendering
function renderTable() {
    summaryBody.innerHTML = '';

    entries.slice(0, 10).forEach(entry => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td style="font-weight: 600;">${entry.driver}</td>
            <td><span class="badge-loc">${entry.destination}</span></td>
            <td>${formatDate(entry.date)}</td>
            <td><span class="badge-trips">${entry.trips} รอบ</span></td>
            <td>วีคที่ ${entry.week}</td>
            <td style="text-align: right; display: flex; gap: 0.5rem; justify-content: flex-end;">
                <button class="btn-edit-row" onclick="editEntry(${entry.id})" title="แก้ไข">
                    <i data-lucide="edit-3"></i>
                </button>
                <button class="btn-delete-row" onclick="deleteEntry(${entry.id})" title="ลบข้อมูล">
                    <i data-lucide="trash-2"></i>
                </button>
            </td>
        `;
        summaryBody.appendChild(row);
    });

    if (entries.length === 0) {
        summaryBody.innerHTML = '<tr><td colspan="6" style="text-align: center; padding: 2rem; color: #94A3B8;">ไม่มีข้อมูลในขณะนี้</td></tr>';
    }
    lucide.createIcons();
}

function updateDashboard() {
    // Current Week Stats
    const currentWeek = getWeekNumber(new Date());
    const weekEntries = entries.filter(e => e.week === currentWeek);
    const totalTrips = weekEntries.reduce((sum, e) => sum + e.trips, 0);

    const activeDrivers = new Set(weekEntries.map(e => e.driver)).size;
    const totalLocs = new Set(entries.map(e => e.destination)).size;

    document.getElementById('weekTrips').innerText = totalTrips;
    document.getElementById('activeDrivers').innerText = activeDrivers;
    document.getElementById('totalLocations').innerText = totalLocs;
}

// PDF & Datalist Logic
function updateDatalist() {
    const list = document.getElementById('driverList');
    const uniqueDrivers = [...new Set(entries.map(e => e.driver))];
    list.innerHTML = uniqueDrivers.map(d => `<option value="${d}">`).join('');
}

function setupExport() {
    document.getElementById('exportPDF').addEventListener('click', () => {
        if (entries.length === 0) {
            showToast('ไม่มีข้อมูลสำหรับส่งออก');
            return;
        }

        // Grouping logic for PDF
        const weeksMap = {};
        entries.forEach(e => {
            const d = new Date(e.date);
            const day = d.getDay() || 7;
            const monday = new Date(d);
            monday.setDate(d.getDate() - day + 1);
            const weekKey = `${monday.getFullYear()}-W${String(e.week).padStart(2, '0')}`;
            if (!weeksMap[weekKey]) weeksMap[weekKey] = { weekNo: e.week, monday, entries: [] };
            weeksMap[weekKey].entries.push(e);
        });

        const months = {};
        Object.values(weeksMap).forEach(w => {
            const mKey = `${w.monday.getFullYear()}-${String(w.monday.getMonth() + 1).padStart(2, '0')}`;
            if (!months[mKey]) months[mKey] = [];
            months[mKey].push(w);
        });

        const monthNames = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];

        // Prepare HTML Content with EXTREME FUTURISTIC DASHBOARD STYLE
        let htmlContent = `
            <!DOCTYPE html>
            <html>
            <head>
                <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@300;400;500;600;700&family=Prompt:wght@400;600;700;800;900&display=swap" rel="stylesheet">
                <style>
                    body { font-family: 'Sarabun', sans-serif !important; color: #1E293B; margin: 0; padding: 0; background: #FFFFFF; line-height: 1.5; }
                    .report-wrapper { padding: 40px; min-height: 100vh; position: relative; }
                    
                    /* TOP ACCENT */
                    .top-line { position: absolute; top: 0; left: 0; right: 0; height: 8px; background: linear-gradient(90deg, #0F172A 0%, #FDB913 50%, #0F172A 100%); }

                    /* MISSION CONTROL HEADER */
                    .mission-header { background: #0F172A; border-radius: 24px; padding: 35px; color: #FFFFFF; display: table; width: 100%; border-collapse: separate; box-shadow: 0 20px 40px rgba(15, 23, 42, 0.2); margin-bottom: 50px; }
                    .header-main { display: table-cell; vertical-align: middle; }
                    .header-stats { display: table-cell; vertical-align: middle; text-align: right; }
                    
                    .tagline { background: rgba(253, 185, 19, 0.1); color: #FDB913; padding: 5px 12px; border-radius: 6px; font-size: 11px; font-weight: 800; border: 1px solid rgba(253, 185, 19, 0.3); display: inline-block; margin-bottom: 12px; }
                    .brand-title { font-family: 'Prompt', sans-serif; font-weight: 900; font-size: 42px; margin: 0; color: #FFFFFF; }
                    .brand-title span { color: #FDB913; }
                    .doc-title { font-size: 15px; opacity: 0.7; margin-top: 5px; font-weight: 500; }
                    
                    .h-stat { display: inline-block; margin-left: 35px; text-align: right; }
                    .h-stat-v { font-family: 'Prompt', sans-serif; font-size: 26px; font-weight: 800; color: #FDB913; }
                    .h-stat-l { font-size: 11px; opacity: 0.5; font-weight: 600; }

                    /* MODERN SECTION DIVIDERS */
                    .month-divider { border-left: 8px solid #FDB913; padding-left: 20px; margin: 70px 0 35px 0; }
                    .month-title-modern { font-family: 'Prompt', sans-serif; font-weight: 900; font-size: 32px; color: #0F172A; }
                    
                    /* CYBER CARDS */
                    .cyber-card { background: #FFFFFF; border-radius: 28px; border: 1px solid #E2E8F0; margin-bottom: 50px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.03); }
                    .card-top { background: #F8FAFC; padding: 25px 35px; border-bottom: 1px solid #E2E8F0; display: table; width: 100%; }
                    .card-info { display: table-cell; vertical-align: middle; }
                    .card-summary { display: table-cell; vertical-align: middle; text-align: right; }
                    
                    .week-title-modern { font-family: 'Prompt', sans-serif; font-weight: 800; font-size: 24px; color: #0F172A; }
                    .week-subtitle { color: #94A3B8; font-size: 14px; margin-top: 4px; }
                    .week-total-glow { background: #0F172A; color: #FDB913; padding: 12px 24px; border-radius: 14px; font-family: 'Prompt', sans-serif; font-weight: 900; font-size: 22px; display: inline-block; }
                    .week-total-glow small { color: #FFF; font-size: 12px; font-weight: 400; margin-right: 10px; opacity: 0.5; }

                    /* DATA STRIP LAYOUT */
                    .data-strip-modern { padding: 25px 35px; border-bottom: 1px solid #F1F5F9; display: table; width: 100%; background: #FFFFFF; }
                    .data-strip-modern:last-child { border-bottom: none; }
                    
                    .driver-profile { display: table-cell; width: 22%; vertical-align: top; }
                    .driver-label-cyber { font-family: 'Prompt', sans-serif; font-weight: 700; font-size: 18px; color: #0F172A; }
                    .driver-sub { font-size: 12px; color: #94A3B8; margin-top: 2px; font-weight: 500; }
                    
                    .dest-cloud { display: table-cell; vertical-align: top; padding: 0 25px; }
                    .dest-pill-cyber { background: #F1F5F9; border: 1px solid #E2E8F0; border-radius: 10px; padding: 8px 14px; display: inline-block; margin: 0 10px 10px 0; font-size: 14px; font-weight: 600; color: #475569; }
                    .dest-pill-cyber span { color: #B45309; font-weight: 900; margin-left: 10px; padding-left: 10px; border-left: 1px solid #CBD5E1; }
                    
                    .trip-metric { display: table-cell; width: 15%; vertical-align: middle; text-align: right; }
                    .metric-val { font-family: 'Prompt', sans-serif; font-size: 28px; font-weight: 900; color: #0F172A; }
                    .metric-unit { font-size: 12px; color: #94A3B8; margin-left: 5px; font-weight: 600; }

                    /* DASHBOARD FOOTER */
                    .dashboard-footer { margin-top: 100px; padding: 45px; background: #0F172A; border-radius: 30px; color: #FFFFFF; display: table; width: 100%; box-shadow: 0 -10px 30px rgba(15, 23, 42, 0.1); }
                    .footer-left { display: table-cell; vertical-align: middle; }
                    .footer-right { display: table-cell; vertical-align: middle; text-align: right; }
                    
                    .footer-brand-text { font-family: 'Prompt', sans-serif; font-weight: 800; font-size: 20px; color: #FDB913; margin-bottom: 8px; }
                    .footer-disclaimer { font-size: 12px; opacity: 0.5; line-height: 1.8; }
                    
                    .total-box-cyber { text-align: right; }
                    .total-label-cyber { font-size: 13px; opacity: 0.6; font-weight: 700; margin-bottom: 8px; }
                    .total-val-cyber { font-family: 'Prompt', sans-serif; font-size: 64px; font-weight: 900; color: #FFFFFF; line-height: 0.8; }
                    .total-val-cyber span { color: #FDB913; font-size: 22px; margin-left: 12px; border-left: 1px solid rgba(255,255,255,0.1); padding-left: 12px; vertical-align: middle; }
                </style>
            </head>
            <body>
                <div class="top-line"></div>
                <div class="report-wrapper">
                    
                    <div class="mission-header">
                        <div class="header-main">
                            <div class="tagline">วิเคราะห์ผลการปฏิบัติงานขนส่ง</div>
                            <h1 class="brand-title">ผึ้งหลวง<span>ซิ่ง</span></h1>
                            <p class="doc-title">สรุปผลการปฏิบัติงานขนส่งรายบุคคล</p>
                        </div>
                        <div class="header-stats">
                            <div class="h-stat">
                                <div class="h-stat-v">${new Date().toLocaleDateString('th-TH')}</div>
                                <div class="h-stat-l">วันที่ออกรายงาน</div>
                            </div>
                            <div class="h-stat">
                                <div class="h-stat-v">${entries.reduce((sum, e) => sum + e.trips, 0)}</div>
                                <div class="h-stat-l">ยอดสรุปสะสมทั้งหมด</div>
                            </div>
                        </div>
                    </div>
        `;

        Object.keys(months).sort((a, b) => b.localeCompare(a)).forEach(monthKey => {
            const [year, month] = monthKey.split('-');
            htmlContent += `
                <div class="month-divider">
                    <div class="month-title-modern">เดือน${monthNames[parseInt(month) - 1]} ${parseInt(year) + 543}</div>
                </div>
            `;

            const monthWeeks = months[monthKey];
            monthWeeks.sort((a, b) => b.monday - a.monday).forEach(w => {
                const weekEntries = w.entries;
                const week = w.weekNo;
                const weekTrips = weekEntries.reduce((s, e) => s + e.trips, 0);
                const range = getWeekRangeDisplay(weekEntries[0].date);

                const driverStats = {};
                weekEntries.forEach(e => {
                    if (!driverStats[e.driver]) driverStats[e.driver] = { total: 0, destMap: {} };
                    driverStats[e.driver].total += e.trips;
                    driverStats[e.driver].destMap[e.destination] = (driverStats[e.driver].destMap[e.destination] || 0) + e.trips;
                });

                htmlContent += `
                    <div class="cyber-card">
                        <div class="card-top">
                            <div class="card-info">
                                <div class="week-title-modern">สัปดาห์ที่ ${week}</div>
                                <div class="week-subtitle">ข้อมูลช่วงวันที่: ${range}</div>
                            </div>
                            <div class="card-summary">
                                <div class="week-total-glow"><small>ยอดสัปดาห์นี้:</small> ${weekTrips}</div>
                            </div>
                        </div>
                        <div class="card-body">
                            ${Object.entries(driverStats).map(([name, stats]) => `
                                <div class="data-strip-modern">
                                    <div class="driver-profile">
                                        <div class="driver-label-cyber">👤 ${name}</div>
                                        <div class="driver-sub">พนักงานขับรถ</div>
                                    </div>
                                    <div class="dest-cloud">
                                        ${Object.entries(stats.destMap).map(([loc, count]) => `
                                            <div class="dest-pill-cyber">${loc}<span>${count}</span></div>
                                        `).join('')}
                                    </div>
                                    <div class="trip-metric">
                                        <div class="metric-val">${stats.total}<span class="metric-unit">รอบ</span></div>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                `;
            });
        });

        htmlContent += `
                    <div class="dashboard-footer">
                        <div class="footer-left">
                            <div class="footer-brand-text">ผึ้งหลวงซิ่ง • ระบบบริหารจัดการดิจิทัล</div>
                            <div class="footer-disclaimer">
                                รายงานนี้ถูกสร้างขึ้นโดยระบบอัตโนมัติเพื่อใช้ในการวิเคราะห์ภายในบริษัทเท่านั้น<br>
                                ข้อมูลถูกซิงค์ผ่านคลาวด์แบบ Real-time จากฐานข้อมูลส่วนกลาง
                            </div>
                        </div>
                        <div class="footer-right">
                            <div class="total-box-cyber">
                                <div class="total-label-cyber">ยอดรวมงานสะสมสุทธิทั้งหมด</div>
                                <div class="total-val-cyber">${entries.reduce((sum, e) => sum + e.trips, 0)}<span>รอบงาน</span></div>
                            </div>
                        </div>
                    </div>
                </div>
            </body>
            </html>
        `;

        const opt = {
            margin: [10, 10],
            filename: `PhuengLuangSaing_Report_${new Date().toISOString().split('T')[0]}.pdf`,
            image: { type: 'jpeg', quality: 1 },
            html2canvas: {
                scale: 2,
                useCORS: true,
                logging: false,
                backgroundColor: '#ffffff'
            },
            jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
        };

        showToast('กำลังวิเคราะห์และสร้างรายงาน Cyber Dashboard...');

        setTimeout(() => {
            html2pdf().from(htmlContent).set(opt).save().then(() => {
                showToast('ดาวน์โหลดเรียบร้อยแล้ว');
            }).catch(err => {
                console.error('PDF Error:', err);
                showToast('❌ ระบบล้มเหลว โปรดลองใหม่อีกครั้ง');
            });
        }, 2000);
    });
}

function setupClear() {
    document.getElementById('clearAll').addEventListener('click', () => {
        if (confirm('⚠️ คำเตือน: คุณต้องการล้างข้อมูลทั้งหมด (รวมถึงใน Cloud) ใช่หรือไม่?')) {
            isWaitingAfterAction = true;
            syncToGoogleSheet({}, 'DELETE_ALL'); // Sync clear to cloud

            entries = [];
            saveData();
            showToast('ล้างข้อมูลทั้งหมดแล้ว');

            setTimeout(() => { isWaitingAfterAction = false; }, 15000);
        }
    });
}

function deleteEntry(id) {
    if (confirm('ยืนยันระบบลบบันทึกนี้ใช่หรือไม่?')) {
        const entryToDelete = entries.find(e => e.id === id);
        if (entryToDelete) {
            isWaitingAfterAction = true;
            syncToGoogleSheet(entryToDelete, 'DELETE');

            entries = entries.filter(e => e.id !== id);
            saveData();
            showToast('ลบและซิงค์สำเร็จ');

            setTimeout(() => { isWaitingAfterAction = false; }, 15000);
        }
    }
}

function editEntry(id) {
    const entry = entries.find(e => e.id === id);
    if (!entry) return;

    editingId = id;

    // Fill the form
    document.getElementById('driverName').value = entry.driver;
    document.getElementById('destination').value = entry.destination;
    document.getElementById('deliveryDate').value = entry.date;
    document.getElementById('tripsCount').value = entry.trips;

    // Change button text
    document.querySelector('.submit-btn').innerHTML = '<i data-lucide="refresh-cw"></i> อัปเดตข้อมูล';
    lucide.createIcons();

    // Switch view
    switchView('entry');

    // Update active nav state
    document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
    document.querySelector('[data-view="entry"]').classList.add('active');
}

// Helpers


function formatDate(dateStr) {
    const d = new Date(dateStr);
    return d.toLocaleDateString('th-TH', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function formatDateFull(dateStr) {
    const d = new Date(dateStr);
    return d.toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function getWeekNumber(d) {
    d = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
    var yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    var weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    return weekNo;
}

function showToast(msg) {
    toast.innerText = msg;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 3000);
}

async function syncToGoogleSheet(data, action = 'ADD') {
    if (!GSHEET_URL) return;
    try {
        const payload = { ...data, action: action };



        await fetch(GSHEET_URL, {
            method: 'POST',
            mode: 'no-cors',
            body: JSON.stringify(payload)
        });
        console.log(`Sync ${action} to Google Sheet: OK`);
    } catch (e) {
        console.error(`Sync ${action} to Google Sheet: Failed`, e);
    }
}

function setupThaiCalendar() {
    if (typeof flatpickr !== 'undefined') {
        flatpickr("#deliveryDate", {
            locale: "th",
            altInput: true,
            altFormat: "j F Y",
            dateFormat: "Y-m-d",
            defaultDate: "today",
            allowInput: false,
            disableMobile: true,
            onValueUpdate: function(selectedDates, dateStr, instance) {
                if (selectedDates[0]) {
                    const y = selectedDates[0].getFullYear();
                    const be = y + 543;
                    setTimeout(() => {
                        instance.altInput.value = instance.altInput.value.replace(y, be);
                    }, 10);
                }
            },
            onReady: function(selectedDates, dateStr, instance) {
                // Pre-fill Thai year if today
                if (selectedDates[0]) {
                    const y = selectedDates[0].getFullYear();
                    const be = y + 543;
                    instance.altInput.value = instance.altInput.value.replace(y, be);
                }
            }
        });
    }
}
