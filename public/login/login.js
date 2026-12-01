import { ApiError, post } from '/shared/api.js';

const form = document.getElementById('loginForm');
const errBox = document.getElementById('loginError');
const btn = document.getElementById('loginBtn');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  errBox.hidden = true;
  btn.disabled = true;
  try {
    const r = await post('/api/auth/login', {
      loginId: document.getElementById('loginId').value.trim(),
      password: document.getElementById('password').value,
    });
    location.href = r.home;
  } catch (err) {
    errBox.textContent = err instanceof ApiError ? err.message : '로그인에 실패했습니다.';
    errBox.hidden = false;
    btn.disabled = false;
  }
});
