document.addEventListener('DOMContentLoaded', () => {
  const bootScreen = document.getElementById('bootScreen');
  const loginScreen = document.getElementById('loginScreen');
  const setupScreen = document.getElementById('setupScreen');
  const appEl = document.getElementById('app');
  const toastEl = document.getElementById('toast');

  const APP_VERSION = '1.0.4';

  let currentUser = null;
  let activePage = 'home';
  let currentLang = localStorage.getItem('hlc-lang') || 'ar';
  let cachedUsers = [];
  let editingUserId = null;

  function t(key) {
    return (window.I18N?.[currentLang] && window.I18N[currentLang][key]) || key;
  }

  function applyLanguage(lang) {
    currentLang = lang === 'en' ? 'en' : 'ar';
    localStorage.setItem('hlc-lang', currentLang);
    document.documentElement.lang = currentLang;
    document.documentElement.dir = currentLang === 'en' ? 'ltr' : 'rtl';

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const val = t(el.dataset.i18n);
      if (val) el.textContent = val;
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const val = t(el.dataset.i18nPlaceholder);
      if (val) el.placeholder = val;
    });

    const langBtns = ['langToggle', 'loginLangToggle', 'setupLangToggle'];
    langBtns.forEach((id) => {
      const b = document.getElementById(id);
      if (b) b.textContent = currentLang === 'ar' ? 'EN' : 'AR';
    });

    updateToday();
    if (!appEl.hidden) {
      const titleEl = document.querySelector(`.menu[data-page="${activePage}"] span[data-i18n]`);
      if (titleEl) document.getElementById('pageTitle').textContent = titleEl.textContent;
      if (currentUser) {
        document.getElementById('userRoleLabel').textContent =
          currentUser.role === 'admin' ? t('role_admin') : t('role_user');
      }
      if (activePage === 'users') renderUsersTable();
      if (activePage === 'audit') loadAuditLogs();
    }
  }

  function updateToday() {
    const todayEl = document.getElementById('today');
    if (todayEl) {
      todayEl.textContent = new Date().toLocaleDateString(
        currentLang === 'en' ? 'en-US' : 'ar-LY',
        { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }
      );
    }
  }

  let toastTimer = null;
  function showToast(msg, isError = false) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.className = `toast show${isError ? ' toast-error' : ''}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('show');
    }, 3200);
  }

  function showOnlyScreen(screen) {
    bootScreen.classList.add('is-hidden');
    loginScreen.classList.add('is-hidden');
    setupScreen.classList.add('is-hidden');
    appEl.hidden = true;

    if (screen === 'setup') {
      setupScreen.classList.remove('is-hidden');
    } else if (screen === 'login') {
      loginScreen.classList.remove('is-hidden');
    } else if (screen === 'app') {
      appEl.hidden = false;
    }
  }

  function switchPage(pageId) {
    activePage = pageId;
    document.querySelectorAll('.menu').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.page === pageId);
    });
    document.querySelectorAll('.page').forEach((sec) => {
      sec.classList.toggle('active', sec.id === pageId);
    });

    const activeBtn = document.querySelector(`.menu[data-page="${pageId}"] span[data-i18n]`);
    if (activeBtn) {
      document.getElementById('pageTitle').textContent = activeBtn.textContent;
    }

    const backBtn = document.getElementById('backToHomeButton');
    if (backBtn) backBtn.hidden = pageId === 'home';

    if (pageId === 'users') loadUsers();
    if (pageId === 'settings') loadSettings();
    if (pageId === 'audit') loadAuditLogs();

    if (window.innerWidth <= 900) {
      appEl.classList.remove('sidebar-open');
    }
  }

  document.querySelectorAll('.menu').forEach((btn) => {
    btn.addEventListener('click', () => switchPage(btn.dataset.page));
  });

  document.getElementById('backToHomeButton')?.addEventListener('click', () => switchPage('home'));

  document.getElementById('sidebarToggle')?.addEventListener('click', () => {
    if (window.innerWidth <= 900) {
      appEl.classList.toggle('sidebar-open');
    } else {
      appEl.classList.toggle('sidebar-collapsed');
    }
  });

  ['langToggle', 'loginLangToggle', 'setupLangToggle'].forEach((id) => {
    document.getElementById(id)?.addEventListener('click', () => {
      applyLanguage(currentLang === 'ar' ? 'en' : 'ar');
    });
  });

  function enterApp() {
    document.getElementById('userName').textContent = currentUser.fullName;
    document.getElementById('userAvatar').textContent = (currentUser.fullName || '؟').trim().charAt(0);
    document.getElementById('userRoleLabel').textContent =
      currentUser.role === 'admin' ? t('role_admin') : t('role_user');
    const sidebarVersion = document.getElementById('sidebarVersion');
    if (sidebarVersion) {
      sidebarVersion.textContent = currentUser.role === 'admin' ? `v${APP_VERSION}` : 'v1.0';
    }
    showOnlyScreen('app');
    switchPage('home');
  }

  async function init() {
    applyLanguage(currentLang);
    try {
      const { needsSetup, authenticated } = await window.Api.getSetupStatus();
      if (needsSetup) {
        showOnlyScreen('setup');
        return;
      }
      if (!authenticated) {
        showOnlyScreen('login');
        return;
      }
      const { user } = await window.Api.me();
      currentUser = user;
      enterApp();
    } catch {
      showOnlyScreen('login');
    }
  }

  // إعداد المدير الأول
  document.getElementById('setupForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msgEl = document.getElementById('setupMessage');
    msgEl.textContent = '';

    const fullName = document.getElementById('setupDisplayName').value.trim();
    const username = document.getElementById('setupUsername').value.trim();
    const password = document.getElementById('setupPassword').value;
    const confirm = document.getElementById('setupConfirmPassword').value;

    if (password !== confirm) {
      msgEl.textContent = t('msg_password_mismatch');
      return;
    }

    try {
      const { user } = await window.Api.setupFirstAdmin({ fullName, username, password });
      currentUser = user;
      enterApp();
    } catch (err) {
      msgEl.textContent = err.message;
    }
  });

  // تسجيل الدخول
  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msgEl = document.getElementById('loginMessage');
    msgEl.textContent = '';

    const username = document.getElementById('loginUsername').value.trim();
    const password = document.getElementById('loginPassword').value;

    try {
      const { user } = await window.Api.login({ username, password });
      currentUser = user;
      enterApp();
    } catch (err) {
      msgEl.textContent = err.message;
    }
  });

  // تسجيل الخروج
  document.getElementById('logoutButton').addEventListener('click', async () => {
    await window.Api.logout().catch(() => {});
    currentUser = null;
    showOnlyScreen('login');
  });

  // إدارة المستخدمين
  const userModal = document.getElementById('userModal');
  const userForm = document.getElementById('userForm');
  const userFormError = document.getElementById('userFormError');

  function openUserModal(user = null) {
    editingUserId = user ? user.id : null;
    userFormError.hidden = true;
    userForm.reset();

    document.getElementById('userModalTitle').textContent = user ? t('user_modal_edit') : t('user_modal_add');
    const usernameField = document.getElementById('userUsernameField');
    const usernameInput = document.getElementById('userUsername');
    const passwordInput = document.getElementById('userPassword');

    if (user) {
      usernameField.hidden = true;
      usernameInput.required = false;
      document.getElementById('userDisplayName').value = user.fullName;
      document.getElementById('userRole').value = user.role;
      passwordInput.required = false;
    } else {
      usernameField.hidden = false;
      usernameInput.required = true;
      passwordInput.required = true;
    }

    userModal.classList.add('show');
    if (user) {
      document.getElementById('userDisplayName').focus();
    } else {
      usernameInput.focus();
    }
  }

  function closeUserModal() {
    userModal.classList.remove('show');
    editingUserId = null;
  }

  document.getElementById('addUserButton').addEventListener('click', () => openUserModal());
  document.getElementById('closeUserModal').addEventListener('click', closeUserModal);
  document.getElementById('cancelUserButton').addEventListener('click', closeUserModal);
  userModal.addEventListener('click', (e) => {
    if (e.target === userModal) closeUserModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && userModal.classList.contains('show')) closeUserModal();
  });

  userForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    userFormError.hidden = true;

    const username = document.getElementById('userUsername').value.trim();
    const fullName = document.getElementById('userDisplayName').value.trim();
    const role = document.getElementById('userRole').value;
    const password = document.getElementById('userPassword').value;

    try {
      if (editingUserId) {
        const payload = { fullName, role };
        if (password) payload.password = password;
        await window.Api.updateUser(editingUserId, payload);
        showToast(t('msg_user_updated'));
      } else {
        await window.Api.createUser({ username, fullName, password, role });
        showToast(t('msg_user_created'));
      }
      closeUserModal();
      loadUsers();
    } catch (err) {
      userFormError.textContent = err.message;
      userFormError.hidden = false;
    }
  });

  function renderUsersTable() {
    const search = document.getElementById('usersSearch').value.trim().toLowerCase();
    const roleFilter = document.getElementById('usersRoleFilter').value;
    const statusFilter = document.getElementById('usersStatusFilter').value;

    const filtered = cachedUsers.filter((u) => {
      if (search && !u.username.toLowerCase().includes(search) && !u.fullName.toLowerCase().includes(search)) {
        return false;
      }
      if (roleFilter && u.role !== roleFilter) return false;
      if (statusFilter !== '' && String(u.isActive) !== statusFilter) return false;
      return true;
    });

    document.getElementById('usersTotalCount').textContent = String(cachedUsers.length);

    const container = document.getElementById('usersTable');
    if (filtered.length === 0) {
      container.innerHTML = `<div class="empty">${escapeHtml(t('empty_users'))}</div>`;
      return;
    }

    const rowsHtml = filtered
      .map(
        (u) => `
      <tr>
        <td>${u.id}</td>
        <td>${escapeHtml(u.fullName)}</td>
        <td dir="ltr">${escapeHtml(u.username)}</td>
        <td><span class="badge">${escapeHtml(u.role === 'admin' ? t('role_admin') : t('role_user'))}</span></td>
        <td><span class="badge ${u.isActive ? 'badge-success' : 'badge-danger'}">${escapeHtml(u.isActive ? t('active') : t('disabled'))}</span></td>
        <td class="actions-cell">
          <button type="button" class="button small-button secondary-button" data-edit-user="${u.id}">${escapeHtml(t('btn_edit'))}</button>
          ${
            u.id !== currentUser?.id
              ? `<button type="button" class="button small-button secondary-button" data-toggle-user="${u.id}" data-active="${u.isActive}">${escapeHtml(u.isActive ? t('btn_disable') : t('btn_enable'))}</button>
                 <button type="button" class="button small-button danger-button" data-del-user="${u.id}">${escapeHtml(t('btn_delete'))}</button>`
              : ''
          }
        </td>
      </tr>`
      )
      .join('');

    container.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>${escapeHtml(t('col_fullname'))}</th>
              <th>${escapeHtml(t('col_username'))}</th>
              <th>${escapeHtml(t('col_role'))}</th>
              <th>${escapeHtml(t('col_status'))}</th>
              <th>${escapeHtml(t('col_actions'))}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>`;

    container.querySelectorAll('[data-edit-user]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const u = cachedUsers.find((item) => item.id === Number(btn.dataset.editUser));
        if (u) openUserModal(u);
      });
    });

    container.querySelectorAll('[data-toggle-user]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const isActive = btn.dataset.active === 'true';
          await window.Api.updateUser(btn.dataset.toggleUser, { isActive: !isActive });
          showToast(isActive ? t('msg_user_disabled') : t('msg_user_enabled'));
          loadUsers();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    container.querySelectorAll('[data-del-user]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!window.confirm(t('confirm_delete_user'))) return;
        try {
          await window.Api.deleteUser(btn.dataset.delUser);
          showToast(t('msg_user_deleted'));
          loadUsers();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
  }

  async function loadUsers() {
    const { users } = await window.Api.getUsers();
    cachedUsers = users;
    renderUsersTable();
  }

  document.getElementById('usersSearch').addEventListener('input', renderUsersTable);
  document.getElementById('usersRoleFilter').addEventListener('change', renderUsersTable);
  document.getElementById('usersStatusFilter').addEventListener('change', renderUsersTable);

  // الإعدادات وتغيير كلمة المرور
  document.getElementById('changePasswordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('changePasswordError');
    errEl.hidden = true;

    const currentPassword = document.getElementById('currentPassword').value;
    const newPassword = document.getElementById('newPassword').value;
    const confirm = document.getElementById('confirmNewPassword').value;

    if (newPassword !== confirm) {
      errEl.textContent = t('msg_password_mismatch');
      errEl.hidden = false;
      return;
    }

    try {
      await window.Api.changePassword({ currentPassword, newPassword });
      e.target.reset();
      showToast(t('msg_password_changed'));
    } catch (err) {
      errEl.textContent = err.message;
      errEl.hidden = false;
    }
  });

  async function loadSettings() {
    const { settings } = await window.Api.getSettings();
    document.getElementById('settingSystemName').value = settings.system_name || '';
    document.getElementById('settingDefaultLanguage').value = settings.default_language || 'ar';
    document.getElementById('settingSessionHours').value = settings.session_timeout_hours || 24;
    if (settings.system_name) document.title = settings.system_name;
  }

  document.getElementById('settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const systemName = document.getElementById('settingSystemName').value.trim();
      await window.Api.updateSettings({
        system_name: systemName,
        default_language: document.getElementById('settingDefaultLanguage').value,
        session_timeout_hours: Number(document.getElementById('settingSessionHours').value),
      });
      if (systemName) document.title = systemName;
      showToast(t('msg_settings_saved'));
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // سجل التدقيق
  async function loadAuditLogs() {
    const action = document.getElementById('auditActionFilter').value.trim();
    const params = { limit: 50 };
    if (action) params.action = action;

    const { logs } = await window.Api.getAuditLogs(params);
    const container = document.getElementById('auditTable');
    if (logs.length === 0) {
      container.innerHTML = `<div class="empty">${escapeHtml(t('empty_audit'))}</div>`;
      return;
    }

    const locale = currentLang === 'en' ? 'en-US' : 'ar-LY';
    const rowsHtml = logs
      .map(
        (log) => `
      <tr>
        <td>${new Date(log.created_at).toLocaleString(locale)}</td>
        <td>${escapeHtml(log.username || '-')}</td>
        <td><span class="badge">${escapeHtml(log.action)}</span></td>
        <td>${escapeHtml(log.entity_type || '-')}</td>
        <td dir="ltr">${escapeHtml(log.ip_address || '-')}</td>
      </tr>`
      )
      .join('');

    container.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>${escapeHtml(t('col_date'))}</th>
              <th>${escapeHtml(t('col_user'))}</th>
              <th>${escapeHtml(t('col_action'))}</th>
              <th>${escapeHtml(t('col_entity'))}</th>
              <th>${escapeHtml(t('col_ip'))}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>`;
  }

  document.getElementById('auditRefreshButton').addEventListener('click', loadAuditLogs);
  document.getElementById('auditActionFilter').addEventListener('input', loadAuditLogs);

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  init();
});
