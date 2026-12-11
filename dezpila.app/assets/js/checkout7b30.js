// Se o navegador restaurar esta página do cache (botão Voltar),
// força um recarregamento do zero -- sem isso, um redirecionamento
// que estava prestes a disparar pode disparar de novo, jogando o
// cliente de volta pro "obrigado" mesmo sem ele ter feito nada.
window.addEventListener('pageshow', function(event){
  if (event.persisted) {
    window.location.reload();
  }
});

// ---------- CLOUDFLARE TURNSTILE (anti-bot) ----------
var turnstileTokenCheckout = '';
window.onTurnstileCheckout = function(token){ turnstileTokenCheckout = token; };

document.addEventListener('DOMContentLoaded', function(){

  var PLANOS = {
    mensal:     { nome: 'Mensal',     telas: '1 tela',  preco: '10,00',  duracao: '1 mês'   },
    trimestral: { nome: 'Trimestral', telas: '2 telas', preco: '19,90',  duracao: '3 meses' },
    semestral:  { nome: 'Semestral',  telas: '3 telas', preco: '39,90',  duracao: '6 meses' },
    anual:      { nome: 'Anual',      telas: '4 telas', preco: '69,90',  duracao: '12 meses'},
    vitalicio:  { nome: 'Vitalício',  telas: '4 telas', preco: '149,90', duracao: 'pagamento único' },
  };

  var params = new URLSearchParams(window.location.search);
  var plano = params.get('plano') || 'mensal';
  if(!PLANOS[plano]) plano = 'mensal';
  var p = PLANOS[plano];

  var summaryEl = document.getElementById('checkoutSummary');
  var formEl = document.getElementById('checkoutForm');
  var pixBox = document.getElementById('pixBox');

  if(summaryEl){
    summaryEl.innerHTML =
      '<div class="plano-nome">' + p.nome + ' — ' + p.telas + '</div>' +
      '<div class="plano-preco">R$ ' + p.preco + ' <span>/ ' + p.duracao + '</span></div>';
  }

  function mostrarPixBox(dados){
    document.getElementById('pixQrImg').src = dados.qr_code_base64;
    document.getElementById('pixCopiaCola').textContent = dados.qr_code;
    pixBox.style.display = 'block';
    pixBox.className = 'pix-box show';
    if(formEl) formEl.style.display = 'none';
    iniciarVerificacao(dados.id);
  }

  // Sem memória de pedidos antigos -- toda visita à página começa do
  // zero, com o formulário em branco, não importa o que aconteceu
  // antes nesse navegador.
  if(formEl) formEl.style.display = 'block';

  // Mascara simples de WhatsApp
  var waInput = document.getElementById('ckWhatsapp');
  if(waInput){
    waInput.addEventListener('input', function(){
      var v = waInput.value.replace(/\D/g,'').slice(0,11);
      if(v.length > 6) v = v.replace(/(\d{2})(\d{5})(\d{0,4})/, '($1) $2-$3');
      else if(v.length > 2) v = v.replace(/(\d{2})(\d{0,5})/, '($1) $2');
      waInput.value = v;
    });
  }

  var form = document.getElementById('checkoutForm');
  var errorBox = document.getElementById('checkoutError');
  var submitBtn = document.getElementById('checkoutSubmit');
  var pollTimer = null;

  if(form){
    form.addEventListener('submit', function(e){
      e.preventDefault();
      errorBox.className = 'checkout-error';
      errorBox.textContent = '';

      var nome = document.getElementById('ckNome').value.trim();
      var email = document.getElementById('ckEmail').value.trim();
      var whatsapp = document.getElementById('ckWhatsapp').value.trim();

      if(!turnstileTokenCheckout){
        errorBox.textContent = 'Aguarde a verificação de segurança carregar e tente novamente.';
        errorBox.className = 'checkout-error show';
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Gerando PIX...';

      fetch('api/gerar-pix.json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plano: plano, nome: nome, email: email, whatsapp: whatsapp, turnstileToken: turnstileTokenCheckout })
      })
      .then(function(res){ return res.json().then(function(data){ return { ok: res.ok, data: data }; }); })
      .then(function(r){
        submitBtn.disabled = false;
        submitBtn.textContent = 'Gerar PIX →';
        if(window.turnstile){ turnstile.reset(); }
        turnstileTokenCheckout = '';

        if(!r.ok || !r.data.ok){
          errorBox.textContent = r.data.error || 'Não foi possível gerar o PIX agora. Tente novamente.';
          errorBox.className = 'checkout-error show';
          return;
        }

        mostrarPixBox({
          id: r.data.id,
          qr_code: r.data.qr_code,
          qr_code_base64: r.data.qr_code_base64
        });
      })
      .catch(function(err){
        console.error('Checkout error:', err);
        submitBtn.disabled = false;
        submitBtn.textContent = 'Gerar PIX →';
        errorBox.textContent = 'Não conseguimos completar agora. Tente novamente ou fale com o suporte.';
        errorBox.className = 'checkout-error show';
        if(window.turnstile){ turnstile.reset(); }
        turnstileTokenCheckout = '';
      });
    });
  }

  var copiarBtn = document.getElementById('pixCopiarBtn');
  if(copiarBtn){
    copiarBtn.addEventListener('click', function(){
      var texto = document.getElementById('pixCopiaCola').textContent;
      navigator.clipboard.writeText(texto).then(function(){
        copiarBtn.textContent = 'Copiado!';
        setTimeout(function(){ copiarBtn.textContent = 'Copiar código'; }, 2000);
      });
    });
  }

  function iniciarVerificacao(id){
    var statusEl = document.getElementById('pixStatus');
    var verificarBtn = document.getElementById('pixVerificarBtn');
    var jaConfirmado = false;

    var falhasSeguidas = 0;

    function verificarStatus(){
      if(jaConfirmado) return;
      fetch('api/consultar-pix5445.json?id=' + encodeURIComponent(id))
        .then(function(res){
          return res.json().then(function(data){ return { ok: res.ok, data: data }; });
        })
        .then(function(r){
          if(!r.ok || r.data.error){
            falhasSeguidas++;
            if(falhasSeguidas >= 3){
              statusEl.className = 'pix-status aguardando';
              statusEl.textContent = '⚠️ Não conseguimos confirmar automaticamente agora. Se você já pagou, aguarde um instante e toque em "Já paguei, verificar agora" — ou fale com o suporte.';
            }
            return;
          }
          falhasSeguidas = 0;
          var statusRecebido = (r.data.status || '').toString().toUpperCase();
          if(['PAID', 'APPROVED', 'COMPLETED'].indexOf(statusRecebido) !== -1){
            jaConfirmado = true;
            clearInterval(pollTimer);
            document.removeEventListener('visibilitychange', onVisibilityChange);
            window.removeEventListener('focus', verificarStatus);
            statusEl.className = 'pix-status pago';
            statusEl.textContent = '✅ Pagamento confirmado! Redirecionando...';
            setTimeout(function(){
              window.location.replace('obrigado.html');
            }, 1200);
          } else {
            statusEl.className = 'pix-status aguardando';
            statusEl.textContent = '⏳ Aguardando pagamento...';
          }
        })
        .catch(function(err){
          console.error('Erro ao consultar PIX:', err);
          falhasSeguidas++;
          if(falhasSeguidas >= 3){
            statusEl.className = 'pix-status aguardando';
            statusEl.textContent = '⚠️ Não conseguimos confirmar automaticamente agora. Se você já pagou, aguarde um instante e toque em "Já paguei, verificar agora" — ou fale com o suporte.';
          }
        });
    }

    // No mobile, quando o usuário sai da aba pra pagar no app do
    // banco, o navegador congela o setInterval. Por isso checamos de
    // novo, na hora, assim que a aba volta a ficar visível/em foco.
    function onVisibilityChange(){
      if(document.visibilityState === 'visible') verificarStatus();
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', verificarStatus);
    if(verificarBtn){
      verificarBtn.addEventListener('click', function(){
        verificarBtn.textContent = 'Verificando...';
        verificarStatus();
        setTimeout(function(){ verificarBtn.textContent = 'Já paguei, verificar agora'; }, 1500);
      });
    }

    pollTimer = setInterval(verificarStatus, 2500);
  }
});
