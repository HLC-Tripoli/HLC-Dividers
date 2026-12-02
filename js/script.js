document.addEventListener('DOMContentLoaded', () => {
  const setupView = document.getElementById('setup-view');
  const loginView = document.getElementById('login-view');
  const appShell = document.getElementById('app-shell');

  let currentUser = null;

  function showOnly(viewEl) {
    setupView.classList.add('hidden');
    loginView.classList.add('hidden');
    appShell.classList.add('hidden');
    viewEl.classList.remove('hidden');
  }

  function switchPage(viewName) {
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    document.querySelectorAll('.page-view').forEach((sec) => {
      sec.style.display = sec.id === `view-${viewName}` ? '' : 'none';
    });

    if (viewName === 'users') loadUsers();
    if (viewName === 'settings') loadSettings();
    if (viewName === 'audit') loadAuditLogs();
  }

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchPage(btn.dataset.view));
  });

  async function init() {
    try {
      const { needsSetup } = await window.Api.getSetupStatus();
      if (needsSetup) {
        showOnly(setupView);
        return;
      }
      const { user } = await window.Api.me();
      currentUser = user;
      enterApp();
    } catch {
      showOnly(loginView);
    }
  }

  function enterApp() {
    document.getElementById('current-user-label').textContent =
      `${currentUser.fullName} (${currentUser.role === 'admin' ? 'مدير' : 'مستخدم'})`;
    showOnly(appShell);
    switchPage('home');
  }

  // إعداد المدير الأول
  document.getElementById('setup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('setup-error');
    errEl.classList.add('hidden');

    const fullName = document.getElementById('setup-fullname').value.trim();
    const username = document.getElementById('setup-username').value.trim();
    const password = document.getElementById('setup-password').value;
    const confirm = document.getElementById('setup-password-confirm').value;

    if (password !== confirm) {
      errEl.textContent = 'كلمتا المرور غير متطابقتين';
      errEl.classList.remove('hidden');
      return;
    }

    try {
      const { user } = await window.Api.setupFirstAdmin({ fullName, username, password });
      currentUser = user;
      enterApp();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    }
  });

  // تسجيل الدخول
  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('login-error');
    errEl.classList.add('hidden');

    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value;

    try {
      const { user } = await window.Api.login({ username, password });
      currentUser = user;
      enterApp();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    }
  });

  // تسجيل الخروج
  document.getElementById('logout-btn').addEventListener('click', async () => {
    await window.Api.logout().catch(() => {});
    currentUser = null;
    showOnly(loginView);
  });

  // إدارة المستخدمين
  document.getElementById('open-add-user-btn').addEventListener('click', () => {
    const form = document.getElementById('add-user-form');
    form.classList.toggle('hidden');
  });

  document.getElementById('add-user-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fullName = document.getElementById('new-user-fullname').value.trim();
    const username = document.getElementById('new-user-username').value.trim();
    const password = document.getElementById('new-user-password').value;
    const role = document.getElementById('new-user-role').value;

    await window.Api.createUser({ fullName, username, password, role });
    e.target.reset();
    e.target.classList.add('hidden');
    loadUsers();
  });

  async function loadUsers() {
    const tbody = document.getElementById('users-tbody');
    tbody.innerHTML = '';
    const { users } = await window.Api.getUsers();
    for (const u of users) {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${u.id}</td>
        <td>${u.fullName}</td>
        <td>${u.username}</td>
        <td>${u.role === 'admin' ? 'مدير' : 'مستخدم'}</td>
        <td>${u.isActive ? 'نشط' : 'معطل'}</td>
        <td>
          ${u.id !== currentUser?.id ? `<button class="btn btn-danger btn-sm" data-del-user="${u.id}">حذف</button>` : '-'}
        </td>
      `;
      tbody.appendChild(tr);
    }

    tbody.querySelectorAll('[data-del-user]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await window.Api.deleteUser(btn.dataset.delUser);
        loadUsers();
      });
    });
  }

  // الإعدادات
  async function loadSettings() {
    const { settings } = await window.Api.getSettings();
    document.getElementById('setting-system-name').value = settings.system_name || '';
    document.getElementById('setting-default-language').value = settings.default_language || 'ar';
    document.getElementById('setting-session-hours').value = settings.session_timeout_hours || 24;
  }

  document.getElementById('settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    await window.Api.updateSettings({
      system_name: document.getElementById('setting-system-name').value.trim(),
      default_language: document.getElementById('setting-default-language').value,
      session_timeout_hours: Number(document.getElementById('setting-session-hours').value),
    });
    const msg = document.getElementById('settings-saved-msg');
    msg.classList.remove('hidden');
    setTimeout(() => { msg.classList.add('hidden'); }, 2500);
  });

  // سجل التدقيق
  async function loadAuditLogs() {
    const tbody = document.getElementById('audit-tbody');
    tbody.innerHTML = '';
    const { logs } = await window.Api.getAuditLogs({ limit: 50 });
    for (const log of logs) {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${new Date(log.created_at).toLocaleString('ar-LY')}</td>
        <td>${log.username || '-'}</td>
        <td>${log.action}</td>
        <td>${log.entity_type || '-'}</td>
        <td>${log.ip_address || '-'}</td>
      `;
      tbody.appendChild(tr);
    }
  }

  document.getElementById('refresh-audit-btn').addEventListener('click', loadAuditLogs);

  init();
});
