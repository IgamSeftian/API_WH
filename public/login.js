'use strict';

const form = document.getElementById('loginForm');
const userIdInput = document.getElementById('userId');
const passwordInput = document.getElementById('password');
const nextInput = document.getElementById('nextInput');
const message = document.getElementById('loginMessage');
const loginButton = document.getElementById('loginButton');
const togglePassword = document.getElementById('togglePassword');

const params = new URLSearchParams(window.location.search);
const next = params.get('next');
if (next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/login')) {
  nextInput.value = next;
}
const error = params.get('error');
if (error) {
  message.textContent = error;
  message.hidden = false;
}

togglePassword.addEventListener('click', () => {
  const show = passwordInput.type === 'password';
  passwordInput.type = show ? 'text' : 'password';
  togglePassword.textContent = show ? 'Sembunyikan' : 'Lihat';
  togglePassword.setAttribute('aria-label', show ? 'Sembunyikan password' : 'Tampilkan password');
});

form.addEventListener('submit', () => {
  loginButton.disabled = true;
  loginButton.textContent = 'Memproses…';
  message.hidden = true;
  if (!userIdInput.value.trim()) {
    message.textContent = 'UserID wajib diisi.';
    message.hidden = false;
    loginButton.disabled = false;
    loginButton.textContent = 'Masuk';
  }
});
