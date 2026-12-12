// ---------- CLOUDFLARE TURNSTILE (anti-bot) ----------
var turnstileTokens = { renew: '', access: '' };
window.onTurnstileRenew = function (token) { turnstileTokens.renew = token; };
window.onTurnstileAccess = function (token) { turnstileTokens.access = token; };

// Carrega o script do Turnstile só quando alguém realmente abre um
// modal que precisa dele -- antes vinha sempre no <head>, mesmo pra
// quem nunca clica em Renovar/Já sou assinante (~640 KiB desperdiçados
// na carga inicial da página, penalizando o LCP à toa).
var turnstileScriptCarregado = false;
function carregarTurnstile() {
  if (turnstileScriptCarregado) return;
  turnstileScriptCarregado = true;
  var s = document.createElement('script');
  s.src = '../challenges.cloudflare.com/turnstile/v0/b/9bc446e81c12/api.js';
  s.async = true;
  s.defer = true;
  document.head.appendChild(s);
}

// ---------- MODAIS (Renovar Acesso / Buscar Acesso) ----------
function resetarFormularioDoModal(id) {
  var overlay = document.getElementById(id);
  if (!overlay) return;
  var form = overlay.querySelector('form');
  if (form) {
    var status = form.querySelector('.modal-status');
    var submitBtn = form.querySelector('button[type="submit"]');
    var emailInput = form.querySelector('input[type="email"]');
    if (status) { status.textContent = ''; status.className = 'modal-status'; }
    if (submitBtn) { submitBtn.disabled = false; }
    if (emailInput) { emailInput.value = ''; }
  }
}
function openModal(id) {
  var overlay = document.getElementById(id);
  if (overlay) {
    carregarTurnstile();
    resetarFormularioDoModal(id);
    overlay.classList.add('open');
    document.body.style.overflow = 'hidden';
  }
}
function closeModal(id) {
  var overlay = document.getElementById(id);
  if (overlay) {
    overlay.classList.remove('open');
    document.body.style.overflow = '';
    // Fecha como se a pagina tivesse recarregado: limpa e-mail
    // digitado e qualquer mensagem/estado que tivesse ficado.
    resetarFormularioDoModal(id);
  }
}

function formatarEspera(segundos) {
  if (segundos < 60) return segundos + ' segundos';
  if (segundos < 3600) {
    var min = Math.ceil(segundos / 60);
    return min + (min === 1 ? ' minuto' : ' minutos');
  }
  var horas = Math.ceil(segundos / 3600);
  return horas + (horas === 1 ? ' hora' : ' horas');
}

document.addEventListener('DOMContentLoaded', function () {

  // Abertura dos modais
  document.querySelectorAll('[data-open-renew]').forEach(function (btn) {
    btn.addEventListener('click', function () { openModal('renewModal'); });
  });
  document.querySelectorAll('[data-open-access]').forEach(function (btn) {
    btn.addEventListener('click', function () { openModal('accessModal'); });
  });

  // Fechamento dos modais
  document.querySelectorAll('[data-close-modal]').forEach(function (btn) {
    var targetId = btn.getAttribute('data-close-modal');
    btn.addEventListener('click', function () { closeModal(targetId); });
  });
  document.querySelectorAll('.modal-overlay').forEach(function (overlay) {
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) closeModal(overlay.id);
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-overlay.open').forEach(function (o) { closeModal(o.id); });
    }
  });

  // ---------- RENOVAR ACESSO ----------
  var renewForm = document.getElementById('renewForm');
  if (renewForm) {
    renewForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var emailInput = document.getElementById('renewEmail');
      var status = document.getElementById('renewStatus');
      var submitBtn = renewForm.querySelector('button[type="submit"]');
      var email = emailInput.value.trim();

      if (!email || !email.includes('@')) {
        status.textContent = 'Informe um e-mail válido.';
        status.className = 'modal-status show error';
        return;
      }

      if (!turnstileTokens.renew) {
        status.textContent = 'Aguarde a verificação de segurança carregar e tente novamente.';
        status.className = 'modal-status show error';
        return;
      }

      submitBtn.disabled = true;
      status.textContent = 'Buscando seu link de renovação...';
      status.className = 'modal-status show';

      fetch('api/renovar.json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email, turnstileToken: turnstileTokens.renew })
      })
        .then(function (res) {
          return res.json().then(function (data) { return { status: res.status, data: data }; });
        })
        .then(function (r) {
          if (r.status === 429) {
            submitBtn.disabled = false;
            status.textContent = 'Você já pediu isso há pouco. Aguarde ' + formatarEspera(r.data.aguardar_segundos || 180) + ' e tente de novo.';
            status.className = 'modal-status show warning';
            return;
          }
          if (r.status === 403) {
            submitBtn.disabled = false;
            status.textContent = r.data.error || 'Verificação de segurança falhou. Tente novamente.';
            status.className = 'modal-status show error';
            return;
          }
          if (r.data.found) {
            // Cliente encontrado -- manda direto pra página de planos de
            // renovação, sem precisar de link por e-mail.
            status.textContent = 'Encontramos seu cadastro! Abrindo a página de renovação...';
            status.className = 'modal-status show success';
            setTimeout(function () { window.location.href = 'renovar.html'; }, 500);
            return; // mantém o botão desabilitado -- a página já está trocando
          }
          // Não encontrado -- nunca revela isso ao cliente, mesma
          // mensagem de sempre (por baixo, o backend já disparou um
          // e-mail de recaptura).
          submitBtn.disabled = false;
          status.textContent = 'Encontramos seu cadastro! Enviamos o link de renovação para o seu e-mail.';
          status.className = 'modal-status show success';
        })
        .catch(function (err) {
          console.error('Órbita Play modal error:', err);
          submitBtn.disabled = false;
          status.textContent = 'Não conseguimos completar agora. Tente novamente ou fale com o suporte.';
          status.className = 'modal-status show error';
        })
        .finally(function () {
          if (window.turnstile) { turnstile.reset(); }
          turnstileTokens.renew = '';
        });
    });
  }

  // ---------- BUSCAR ACESSO (Já sou assinante) ----------
  var accessForm = document.getElementById('accessForm');
  if (accessForm) {
    accessForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var emailInput = document.getElementById('accessEmail');
      var status = document.getElementById('accessStatus');
      var submitBtn = accessForm.querySelector('button[type="submit"]');
      var email = emailInput.value.trim();

      if (!email || !email.includes('@')) {
        status.textContent = 'Informe um e-mail válido.';
        status.className = 'modal-status show error';
        return;
      }

      if (!turnstileTokens.access) {
        status.textContent = 'Aguarde a verificação de segurança carregar e tente novamente.';
        status.className = 'modal-status show error';
        return;
      }

      submitBtn.disabled = true;
      status.textContent = 'Verificando seu cadastro...';
      status.className = 'modal-status show';

      fetch('api/buscar-acesso.json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email, turnstileToken: turnstileTokens.access })
      })
        .then(function (res) {
          return res.json().then(function (data) { return { status: res.status, data: data }; });
        })
        .then(function (r) {
          if (window.turnstile) { turnstile.reset(); }
          turnstileTokens.access = '';
          if (r.status === 429) {
            submitBtn.disabled = false;
            status.textContent = r.data.error || 'Muitas tentativas. Tente novamente mais tarde.';
            status.className = 'modal-status show warning';
            return;
          }
          if (r.status === 403) {
            submitBtn.disabled = false;
            status.textContent = r.data.error || 'Verificação de segurança falhou. Tente novamente.';
            status.className = 'modal-status show error';
            return;
          }
          if (r.data.found && r.data.panel_url) {
            status.textContent = 'Encontramos seu cadastro! Abrindo seu painel...';
            status.className = 'modal-status show success';
            // Envia um formulario POST de verdade pro painel, com o
            // e-mail preenchido -- o painel so aceita $_POST['email'],
            // nao aceita via link/query string.
            var formAuto = document.createElement('form');
            formAuto.method = 'POST';
            formAuto.action = r.data.panel_url;
            var inputEmail = document.createElement('input');
            inputEmail.type = 'hidden';
            inputEmail.name = 'email';
            inputEmail.value = email;
            formAuto.appendChild(inputEmail);
            document.body.appendChild(formAuto);
            formAuto.submit();
          } else {
            submitBtn.disabled = false;
            status.textContent = 'Não encontramos esse e-mail na nossa base de dados. Verifique se digitou certo ou se realmente assinou conosco.';
            status.className = 'modal-status show error';
          }
        })
        .catch(function (err) {
          console.error('Órbita Play modal error:', err);
          submitBtn.disabled = false;
          status.textContent = 'Não conseguimos completar agora. Tente novamente ou fale com o suporte.';
          status.className = 'modal-status show error';
          if (window.turnstile) { turnstile.reset(); }
          turnstileTokens.access = '';
        });
    });
  }

  // ---------- MENU MOBILE ----------
  var menuToggle = document.querySelector('.menu-toggle');
  var navLinks = document.querySelector('.nav-links');
  if (menuToggle && navLinks) {
    menuToggle.addEventListener('click', function () {
      navLinks.classList.toggle('open');
    });
  }

  // ---------- CONTADOR REAL DE "PESSOAS NA PÁGINA" (api/visitantes.php) ----------
  var viewersEls = document.querySelectorAll('#viewersCount');
  if (viewersEls.length) {
    var chipEls = document.querySelectorAll('.live-chip');
    chipEls.forEach(function (c) { c.style.visibility = 'hidden'; });

    var vid = '';
    try { vid = localStorage.getItem('dp_vid') || ''; } catch (e) { }
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(vid)) {
      vid = 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
      try { localStorage.setItem('dp_vid', vid); } catch (e) { }
    }

    function atualizarVisitantes() {
      if (document.visibilityState === 'hidden') return;
      fetch('api/visitantes5445.json?id=' + encodeURIComponent(vid), { cache: 'no-store' })
        .then(function (res) { if (!res.ok) throw new Error(res.status); return res.json(); })
        .then(function (data) {
          if (typeof data.online !== 'number') throw new Error('resposta invalida');
          viewersEls.forEach(function (el) { el.textContent = data.online; });
          chipEls.forEach(function (c) { c.style.visibility = ''; });
        })
        .catch(function () {
          chipEls.forEach(function (c) { c.style.display = 'none'; });
        });
    }

    atualizarVisitantes();
    setInterval(atualizarVisitantes, 60000);
    document.addEventListener('visibilitychange', atualizarVisitantes);
  }

  // ---------- TOOLTIP DO BOTÃO WHATSAPP (aparece entre 50% e 70% de scroll) ----------
  var waFloat = document.querySelector('.whatsapp-float');
  var waTooltip = waFloat ? waFloat.querySelector('.whatsapp-tooltip') : null;
  if (waFloat && waTooltip) {
    var waTooltipVisible = false;
    var getScrollPercent = function () {
      var doc = document.documentElement;
      var scrollTop = window.pageYOffset || doc.scrollTop || document.body.scrollTop || 0;
      var scrollHeight = (doc.scrollHeight || document.body.scrollHeight) - doc.clientHeight;
      if (scrollHeight <= 0) return 0;
      return (scrollTop / scrollHeight) * 100;
    };
    var updateWaTooltip = function () {
      var p = getScrollPercent();
      var shouldShow = p >= 50 && p <= 70;
      if (shouldShow && !waTooltipVisible) {
        waTooltip.classList.add('show');
        waTooltipVisible = true;
      } else if (!shouldShow && waTooltipVisible) {
        waTooltip.classList.remove('show');
        waTooltipVisible = false;
      }
    };
    window.addEventListener('scroll', updateWaTooltip, { passive: true });
    updateWaTooltip();
  }
});
