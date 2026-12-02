/* FinanDobra · Loja digital · Fase 1
   Usa o mesmo supabase.js, config.js e login da app de contabilidade. */
(function () {
  "use strict";
  const EN = window.FD_LANG === "en";
  const T = (pt, en) => (EN ? en : pt);
  const BASE = EN ? "/en/shop/" : "/loja/";
  const APP = EN ? "/en/" : "/";
  const FN = FD_SUPABASE.url.replace(/\/$/, "") + "/functions/v1/";
  const sb = window.supabase.createClient(FD_SUPABASE.url, FD_SUPABASE.key);

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (c, moeda = "ZAR") => new Intl.NumberFormat(EN ? "en-ZA" : "pt-PT", { style: "currency", currency: moeda, currencyDisplay: "narrowSymbol" }).format((c || 0) / 100);
  const data = (d) => (d ? new Date(d).toLocaleString(EN ? "en-GB" : "pt-PT", { dateStyle: "medium", timeStyle: "short" }) : "");
  const paras = (t) => esc(t).split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`).join("");
  const slugify = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const nomeP = (p) => (EN ? p.nome_en : p.nome_pt) || p.nome_pt;
  const resumoP = (p) => (EN ? p.resumo_en : p.resumo_pt) || "";
  const descP = (p) => (EN ? p.descricao_en : p.descricao_pt) || "";
  const iniciais = (s) => String(s || "FD").split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

  const ESTADOS = {
    aguarda_pagamento: T("A aguardar pagamento", "Awaiting payment"),
    em_revisao: T("Pagamento em revisão", "Payment under review"),
    pago: T("Pago", "Paid"),
    expirado: T("Expirado", "Expired"),
    cancelado: T("Cancelado", "Cancelled"),
    reembolsado: T("Reembolsado", "Refunded"),
    pendente: T("Pendente", "Pending"),
    aprovado: T("Aprovado", "Approved"),
    rejeitado: T("Rejeitado", "Rejected"),
    publicado: T("Publicado", "Published"),
    rascunho: T("Rascunho", "Draft"),
    arquivado: T("Arquivado", "Archived"),
  };
  const estado = (e) => `<span class="estado ${esc(e)}">${esc(ESTADOS[e] || e)}</span>`;
  const TIPOS = { digital_download: T("Download", "Download"), business_kit: T("Kit", "Kit") };

  const ERROS = {
    SEM_SESSAO: T("Entre na sua conta para continuar.", "Please sign in to continue."),
    PRODUTO_INDISPONIVEL: T("Este produto já não está disponível.", "This product is no longer available."),
    JA_COMPRADO: T("Já comprou este produto. Está em «As minhas compras».", "You already own this product. It is in “My purchases”."),
    FICHEIRO_EM_FALTA: T("O comprovativo não foi carregado. Tente de novo.", "The proof of payment did not upload. Please try again."),
    ESTADO_INVALIDO: T("Este pedido já não aceita esta ação.", "This order no longer accepts this action."),
    SO_ADMIN: T("Só o administrador pode fazer isto.", "Only the administrator can do this."),
    MOTIVO_OBRIGATORIO: T("Escreva o motivo da rejeição.", "Please enter the reason for rejection."),
    PAYSTACK_NAO_CONFIGURADO: T("O pagamento por cartão ainda não está ativo.", "Card payment is not active yet."),
  };
  const msg = (e) => {
    const m = String((e && (e.message || e.erro)) || e || "");
    const k = Object.keys(ERROS).find((c) => m.includes(c));
    return k ? ERROS[k] : m || T("Ocorreu um erro.", "Something went wrong.");
  };
  function toast(t, mau) {
    const d = document.createElement("div");
    d.className = "toast" + (mau ? " mau" : "");
    d.textContent = t;
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 4200);
  }

  const st = { user: null, admin: false, defs: null };

  // ---------- Navegação ----------
  function go(q) { history.pushState(null, "", BASE + (q ? "?" + q : "")); route(); }
  window.addEventListener("popstate", route);
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-go]");
    if (a) { e.preventDefault(); go(a.dataset.go); }
  });

  function cabecalho() {
    const q = new URLSearchParams(location.search);
    const v = q.get("v") || "";
    const outra = EN ? "/loja/" + location.search : "/en/shop/" + location.search;
    $("#nav").innerHTML = `
      <a data-go="" href="${BASE}" class="${!v && !q.get("p") ? "on" : ""}">${T("Loja", "Shop")}</a>
      ${st.user ? `<a data-go="v=compras" href="${BASE}?v=compras" class="${v === "compras" ? "on" : ""}">${T("As minhas compras", "My purchases")}</a>` : ""}
      ${st.admin ? `<a data-go="v=admin" href="${BASE}?v=admin" class="${v === "admin" ? "on" : ""}">${T("Gerir loja", "Manage shop")}</a>` : ""}
      ${st.user ? `<button id="sair" title="${esc(st.user.email)}">${T("Sair", "Sign out")}</button>` : `<a data-go="v=entrar" href="${BASE}?v=entrar">${T("Entrar", "Sign in")}</a>`}
      <a href="${esc(outra)}">${EN ? "PT" : "EN"}</a>
      <a href="${APP}">${T("Abrir a FinanDobra", "Open FinanDobra")}</a>`;
    const s = $("#sair");
    if (s) s.onclick = async () => { await sb.auth.signOut(); toast(T("Sessão terminada.", "Signed out.")); };
  }

  async function route() {
    cabecalho();
    const q = new URLSearchParams(location.search);
    const main = $("#main");
    main.innerHTML = `<p class="muted">${T("A carregar…", "Loading…")}</p>`;
    try {
      if (q.get("p")) await vProduto(q.get("p"));
      else if (q.get("pedido")) await vPedido(q.get("pedido"));
      else if (q.get("v") === "compras") await vCompras();
      else if (q.get("v") === "admin") await vAdmin(q.get("t") || "rever");
      else if (q.get("v") === "entrar") vEntrar(q.get("next") || "");
      else await vCatalogo(q.get("c") || "");
    } catch (e) {
      main.innerHTML = `<div class="aviso mau">${esc(msg(e))}</div>`;
    }
    window.scrollTo(0, 0);
  }

  async function defs() {
    if (!st.defs) { const r = await sb.from("loja_definicoes").select("*").eq("id", 1).single(); if (r.error) throw r.error; st.defs = r.data; }
    return st.defs;
  }

  // Chama uma Edge Function com a mesma ligação (e a mesma sessão) que o resto da loja usa.
  async function chamarFuncao(nome, corpo) {
    const { data: s } = await sb.auth.getSession();
    if (!s.session) throw new Error("SEM_SESSAO");
    const { data, error } = await sb.functions.invoke(nome, { body: corpo });
    if (error) {
      let m = error.message || "Erro";
      try { const j = await error.context.json(); if (j && j.erro) m = j.erro; } catch (_) { /* sem corpo JSON */ }
      throw new Error(m);
    }
    return typeof data === "string" ? JSON.parse(data) : data;
  }

  // ---------- Catálogo ----------
  async function vCatalogo(cat) {
    const [c, p] = await Promise.all([
      sb.from("loja_categorias").select("*").order("ordem"),
      sb.from("loja_produtos").select("id,slug,tipo,nome_pt,nome_en,resumo_pt,resumo_en,imagem_url,preco_cent,categoria_id,ordem").eq("estado", "publicado").order("ordem"),
    ]);
    if (c.error) throw c.error;
    if (p.error) throw p.error;
    const cats = c.data || [];
    const catSel = cats.find((x) => x.slug === cat);
    const lista = (p.data || []).filter((x) => !catSel || x.categoria_id === catSel.id);
    $("#main").innerHTML = `
      <section class="hero">
        <h1>${T("Ferramentas e templates para a sua contabilidade", "Tools and templates for your accounting")}</h1>
        <p class="muted">${T("Templates Excel, kits e guias feitos por quem foi Chefe de Contabilidade num banco durante 17 anos. Compra única, download imediato.", "Excel templates, kits and guides made by a former bank Chief of Accounting with 17 years of experience. One-off purchase, instant download.")}</p>
      </section>
      <div class="filtros">
        <a class="chip ${!catSel ? "on" : ""}" data-go="" href="${BASE}">${T("Todos", "All")}</a>
        ${cats.map((x) => `<a class="chip ${catSel && catSel.id === x.id ? "on" : ""}" data-go="c=${esc(x.slug)}" href="${BASE}?c=${esc(x.slug)}">${esc(EN ? x.nome_en : x.nome_pt)}</a>`).join("")}
        <input class="busca" id="busca" type="search" placeholder="${T("Pesquisar…", "Search…")}">
      </div>
      <div class="grelha" id="grelha"></div>`;
    const desenhar = (f) => {
      const v = lista.filter((x) => !f || (nomeP(x) + " " + resumoP(x)).toLowerCase().includes(f.toLowerCase()));
      $("#grelha").innerHTML = v.length ? v.map(cartao).join("") : `<p class="muted">${T("Ainda não há produtos aqui.", "No products here yet.")}</p>`;
    };
    desenhar("");
    $("#busca").oninput = (e) => desenhar(e.target.value.trim());
  }
  function cartao(p) {
    const img = p.imagem_url ? `style="background-image:url('${esc(p.imagem_url)}')"` : "";
    return `<article class="cartao">
      <div class="img" ${img}>${p.imagem_url ? "" : esc(iniciais(nomeP(p)))}</div>
      <div class="corpo">
        <span class="etiqueta">${esc(TIPOS[p.tipo] || p.tipo)}</span>
        <h3>${esc(nomeP(p))}</h3>
        <p>${esc(resumoP(p))}</p>
        <div class="pe"><span class="preco">${money(p.preco_cent)}</span>
          <a class="btn peq" data-go="p=${esc(p.slug)}" href="${BASE}?p=${esc(p.slug)}">${T("Ver produto", "View")}</a></div>
      </div></article>`;
  }

  // ---------- Produto ----------
  async function vProduto(slug) {
    const r = await sb.from("loja_produtos").select("*").eq("slug", slug).maybeSingle();
    if (r.error) throw r.error;
    const p = r.data;
    if (!p) { $("#main").innerHTML = `<div class="aviso mau">${ERROS.PRODUTO_INDISPONIVEL}</div><a data-go="" href="${BASE}">${T("Voltar à loja", "Back to the shop")}</a>`; return; }
    document.title = nomeP(p) + " · FinanDobra";
    let jaTem = false;
    if (st.user) {
      const a = await sb.from("loja_acessos").select("id").eq("produto_id", p.id).eq("user_id", st.user.id).eq("ativo", true).limit(1);
      jaTem = !!(a.data && a.data.length);
    }
    const img = p.imagem_url ? `style="background:url('${esc(p.imagem_url)}') center/cover"` : `style="background:var(--accent-soft);display:flex;align-items:center;justify-content:center;font:700 54px var(--display);color:var(--accent)"`;
    let acoes;
    if (p.estado !== "publicado") acoes = `<div class="aviso atencao">${T("Rascunho: só o administrador vê esta página.", "Draft: only the administrator can see this page.")}</div>`;
    else if (jaTem) acoes = `<div class="aviso bom">${T("Já tem este produto.", "You already own this product.")}</div><a class="btn" data-go="v=compras" href="${BASE}?v=compras">${T("Ir para as minhas compras", "Go to my purchases")}</a>`;
    else if (!st.user) acoes = `<a class="btn" data-go="v=entrar&next=${encodeURIComponent("p=" + p.slug)}" href="#">${T("Entrar para comprar", "Sign in to buy")}</a>
        <p class="nota">${T("Use a mesma conta da FinanDobra. Ainda não tem?", "Use your FinanDobra account. Don’t have one?")} <a href="${APP}">${T("Criar conta grátis", "Create a free account")}</a></p>`;
    else acoes = `<button class="btn" id="b-paystack">${T("Pagar com cartão ou EFT", "Pay by card or EFT")}</button>
        <p class="nota">${T("Pagamento seguro no Paystack, em rands (ZAR). Cartões de qualquer país: o seu banco faz a conversão. Download imediato.", "Secure payment on Paystack, in rand (ZAR). Cards from any country: your bank converts the amount. Instant download.")}</p>
        <button class="btn sec" id="b-manual">${T("Pagar por transferência bancária", "Pay by bank transfer")}</button>
        <p class="nota">${T("Acesso após confirmação do pagamento.", "Access after the payment is confirmed.")}</p>`;
    $("#main").innerHTML = `
      <p><a data-go="" href="${BASE}">← ${T("Loja", "Shop")}</a></p>
      <div class="produto">
        <div><div class="img" ${img}>${p.imagem_url ? "" : esc(iniciais(nomeP(p)))}</div>
          <div class="caixa" style="margin-top:16px">${paras(descP(p)) || `<p class="muted">${esc(resumoP(p))}</p>`}</div></div>
        <div class="caixa">
          <span class="etiqueta">${esc(TIPOS[p.tipo] || p.tipo)}</span>
          <h1>${esc(nomeP(p))}</h1>
          <p class="muted">${esc(resumoP(p))}</p>
          <p class="preco" style="font-size:26px">${money(p.preco_cent)}</p>
          <div class="acoes">${acoes}</div>
        </div>
      </div>`;
    const comprar = async (canal, b) => {
      b.disabled = true;
      try {
        const j = await chamarFuncao("loja-checkout", { slug: p.slug, canal, lang: EN ? "en" : "pt" });
        if (canal === "paystack") location.href = j.url;
        else go("pedido=" + j.pedido.id);
      } catch (e) { toast(msg(e), true); b.disabled = false; }
    };
    if ($("#b-paystack")) $("#b-paystack").onclick = (e) => comprar("paystack", e.currentTarget);
    if ($("#b-manual")) $("#b-manual").onclick = (e) => comprar("manual", e.currentTarget);
  }

  // ---------- Pedido ----------
  async function vPedido(id, tentativa = 0) {
    if (!st.user) return vEntrar("pedido=" + id);
    let r = await sb.from("loja_pedidos").select("*, loja_itens(nome, preco_cent, produto_id)").eq("id", id).maybeSingle();
    if (r.error) throw r.error;
    let p = r.data;
    if (!p) throw new Error(T("Pedido não encontrado.", "Order not found."));
    // Regresso do Paystack: confirmar já, sem esperar pelo webhook
    if (p.canal === "paystack" && p.estado !== "pago" && tentativa < 5) {
      try {
        const v = await chamarFuncao("loja-verificar", { pedido_id: id });
        if (v.estado !== p.estado) { r = await sb.from("loja_pedidos").select("*, loja_itens(nome, preco_cent, produto_id)").eq("id", id).single(); p = r.data; }
      } catch (_) { /* tenta outra vez abaixo */ }
    }
    const comp = await sb.from("loja_comprovativos").select("*").eq("pedido_id", id).order("criado_em", { ascending: false }).limit(1);
    const ultimo = comp.data && comp.data[0];
    const d = await defs();
    const item = (p.loja_itens && p.loja_itens[0]) || {};
    let bloco = "";
    if (p.estado === "pago") {
      bloco = `<div class="aviso bom">${T("Pagamento confirmado. O seu produto já está disponível.", "Payment confirmed. Your product is ready.")}</div>
        <a class="btn" data-go="v=compras" href="${BASE}?v=compras">${T("Descarregar agora", "Download now")}</a>`;
    } else if (p.canal === "paystack" && p.estado === "aguarda_pagamento") {
      bloco = `<div class="aviso atencao">${T("Ainda não recebemos a confirmação do Paystack. Esta página atualiza sozinha.", "We have not received Paystack’s confirmation yet. This page updates automatically.")}</div>`;
      if (tentativa < 5) setTimeout(() => { if (new URLSearchParams(location.search).get("pedido") === id) vPedido(id, tentativa + 1).catch(() => {}); }, 4000);
    } else if (p.canal === "manual" && p.estado === "aguarda_pagamento") {
      bloco = `${ultimo && ultimo.estado === "rejeitado" ? `<div class="aviso mau">${T("O comprovativo anterior foi rejeitado:", "Your previous proof was rejected:")} ${esc(ultimo.motivo)}</div>` : ""}
        <h3>${T("Como pagar", "How to pay")}</h3>
        <div class="aviso">${paras(EN ? d.instrucoes_en : d.instrucoes_pt)}</div>
        <dl class="linhas">
          <dt>${T("Valor exato", "Exact amount")}</dt><dd class="mono">${money(p.total_cent, p.moeda)}</dd>
          <dt>${T("Referência", "Reference")}</dt><dd class="mono">${esc(p.referencia)}</dd>
          <dt>${T("Pagar até", "Pay by")}</dt><dd>${data(p.expira_em)}</dd>
        </dl>
        <h3 style="margin-top:18px">${T("Enviar o comprovativo", "Upload your proof of payment")}</h3>
        <form class="form" id="f-comp">
          <input type="file" id="ficheiro" accept="application/pdf,image/jpeg,image/png" required>
          <p class="nota">${T("PDF, JPG ou PNG, até 5 MB.", "PDF, JPG or PNG, up to 5 MB.")}</p>
          <button class="btn" type="submit">${T("Enviar comprovativo", "Upload proof")}</button>
        </form>`;
    } else if (p.estado === "em_revisao") {
      bloco = `<div class="aviso atencao">${T("Recebemos o seu comprovativo. Vamos confirmar o pagamento, normalmente em 1 a 2 dias úteis. Depois disso, o ficheiro aparece em «As minhas compras».", "We received your proof of payment. We will confirm it, usually within 1–2 business days. Your file will then appear in «My purchases».")}</div>`;
    } else {
      bloco = `<div class="aviso mau">${T("Este pedido já não está ativo.", "This order is no longer active.")}</div>
        <a class="btn sec" data-go="" href="${BASE}">${T("Voltar à loja", "Back to the shop")}</a>`;
    }
    $("#main").innerHTML = `
      <h1>${T("Pedido", "Order")} <span class="mono">${esc(p.referencia)}</span></h1>
      <p>${estado(p.estado)} <span class="muted">· ${data(p.criado_em)}</span></p>
      <div class="caixa"><dl class="linhas">
        <dt>${T("Produto", "Product")}</dt><dd>${esc(item.nome)}</dd>
        <dt>${T("Total", "Total")}</dt><dd class="mono">${money(p.total_cent, p.moeda)}</dd>
        <dt>${T("Pagamento", "Payment")}</dt><dd>${p.canal === "paystack" ? T("Cartão ou EFT (Paystack)", "Card or EFT (Paystack)") : T("Transferência bancária", "Bank transfer")}</dd>
      </dl></div>
      <div class="caixa">${bloco}</div>`;
    const f = $("#f-comp");
    if (f) f.onsubmit = async (e) => {
      e.preventDefault();
      const fi = $("#ficheiro").files[0];
      if (!fi) return;
      if (fi.size > 5 * 1024 * 1024) return toast(T("O ficheiro tem mais de 5 MB.", "The file is larger than 5 MB."), true);
      const b = f.querySelector("button"); b.disabled = true;
      try {
        const nome = Date.now() + "-" + fi.name.replace(/[^\w.-]+/g, "_");
        const caminho = `${st.user.id}/${p.id}/${nome}`;
        const up = await sb.storage.from("loja-comprovativos").upload(caminho, fi, { contentType: fi.type });
        if (up.error) throw up.error;
        const rr = await sb.rpc("loja_enviar_comprovativo", { p_pedido: p.id, p_caminho: caminho });
        if (rr.error) throw rr.error;
        toast(T("Comprovativo enviado.", "Proof uploaded."));
        vPedido(id);
      } catch (er) { toast(msg(er), true); b.disabled = false; }
    };
  }

  // ---------- As minhas compras ----------
  async function vCompras() {
    if (!st.user) return vEntrar("v=compras");
    const [f, p] = await Promise.all([
      sb.rpc("loja_meus_ficheiros"),
      sb.from("loja_pedidos").select("id,referencia,canal,estado,total_cent,moeda,criado_em,loja_itens(nome)").order("criado_em", { ascending: false }),
    ]);
    if (f.error) throw f.error;
    if (p.error) throw p.error;
    const porProduto = {};
    (f.data || []).forEach((x) => { (porProduto[x.produto_slug] = porProduto[x.produto_slug] || { nome: EN ? x.produto_nome_en : x.produto_nome_pt, fs: [] }).fs.push(x); });
    const prods = Object.values(porProduto);
    $("#main").innerHTML = `
      <h1>${T("As minhas compras", "My purchases")}</h1>
      <h2 style="margin-top:20px">${T("Downloads", "Downloads")}</h2>
      ${prods.length ? prods.map((x) => `<div class="caixa"><h3>${esc(x.nome)}</h3>
          ${x.fs.map((fi) => `<p><button class="btn peq" data-dl="${esc(fi.ficheiro_id)}" data-caminho="${esc(fi.caminho)}" data-nome="${esc(fi.nome)}">⬇ ${esc(fi.nome)}</button></p>`).join("")}</div>`).join("")
        : `<p class="muted">${T("Ainda não tem produtos.", "You have no products yet.")} <a data-go="" href="${BASE}">${T("Ver a loja", "Browse the shop")}</a></p>`}
      <h2 style="margin-top:26px">${T("Pedidos", "Orders")}</h2>
      <div class="tab-wrap"><table><thead><tr><th>${T("Referência", "Reference")}</th><th>${T("Produto", "Product")}</th><th>${T("Data", "Date")}</th><th>${T("Estado", "Status")}</th><th class="num">${T("Total", "Total")}</th></tr></thead>
      <tbody>${(p.data || []).map((o) => `<tr><td><a data-go="pedido=${esc(o.id)}" href="${BASE}?pedido=${esc(o.id)}" class="mono">${esc(o.referencia)}</a></td>
        <td>${esc((o.loja_itens[0] || {}).nome)}</td><td>${data(o.criado_em)}</td><td>${estado(o.estado)}</td><td class="num">${money(o.total_cent, o.moeda)}</td></tr>`).join("") || `<tr><td colspan="5" class="muted">${T("Sem pedidos.", "No orders.")}</td></tr>`}</tbody></table></div>`;
    $$("[data-dl]").forEach((b) => (b.onclick = async () => {
      b.disabled = true;
      try {
        const s = await sb.storage.from("loja-ficheiros").createSignedUrl(b.dataset.caminho, 300, { download: b.dataset.nome });
        if (s.error) throw s.error;
        await sb.rpc("loja_registar_download", { p_ficheiro: b.dataset.dl });
        location.href = s.data.signedUrl;
      } catch (e) { toast(msg(e), true); }
      b.disabled = false;
    }));
  }

  // ---------- Entrar ----------
  function vEntrar(next) {
    $("#main").innerHTML = `
      <div class="caixa" style="max-width:440px;margin:0 auto">
        <h1>${T("Entrar", "Sign in")}</h1>
        <p class="muted">${T("Use a mesma conta da FinanDobra.", "Use your FinanDobra account.")}</p>
        <form class="form" id="f-entrar">
          <label>Email<input type="email" id="e-mail" autocomplete="email" required></label>
          <label>${T("Palavra-passe", "Password")}<input type="password" id="e-pass" autocomplete="current-password" required></label>
          <button class="btn" type="submit">${T("Entrar", "Sign in")}</button>
        </form>
        <p class="nota">${T("Não tem conta ou esqueceu a palavra-passe?", "No account, or forgot your password?")} <a href="${APP}">${T("Abrir a FinanDobra", "Open FinanDobra")}</a></p>
      </div>`;
    $("#f-entrar").onsubmit = async (e) => {
      e.preventDefault();
      const b = e.target.querySelector("button"); b.disabled = true;
      const r = await sb.auth.signInWithPassword({ email: $("#e-mail").value.trim(), password: $("#e-pass").value });
      if (r.error) { toast(T("Email ou palavra-passe incorretos.", "Wrong email or password."), true); b.disabled = false; return; }
      st.user = r.data.user;
      st.admin = !!(await sb.rpc("loja_admin")).data;
      go(next);
    };
  }

  // ---------- Gerir loja (administrador) ----------
  async function vAdmin(t) {
    if (!st.admin) { $("#main").innerHTML = `<div class="aviso mau">${ERROS.SO_ADMIN}</div>`; return; }
    const abas = [["rever", T("Pagamentos a rever", "Payments to review")], ["pedidos", T("Pedidos", "Orders")], ["produtos", T("Produtos", "Products")], ["categorias", T("Categorias", "Categories")], ["definicoes", T("Definições", "Settings")]];
    $("#main").innerHTML = `<h1>${T("Gerir loja", "Manage shop")}</h1>
      <nav class="abas">${abas.map(([k, n]) => `<a href="${BASE}?v=admin&t=${k}" data-go="v=admin&t=${k}" class="${t === k ? "on" : ""}">${n}</a>`).join("")}</nav>
      <div id="adm"></div>`;
    const el = $("#adm");
    if (t === "rever") return aRever(el);
    if (t === "pedidos") return aPedidos(el);
    if (t === "produtos") return aProdutos(el);
    if (t === "categorias") return aCategorias(el);
    if (t === "definicoes") return aDefinicoes(el);
  }

  async function aRever(el) {
    const r = await sb.from("loja_comprovativos").select("id,caminho,criado_em,pedido_id,loja_pedidos(referencia,email,total_cent,moeda)").eq("estado", "pendente").order("criado_em");
    if (r.error) throw r.error;
    const l = r.data || [];
    el.innerHTML = l.length ? l.map((c) => `<div class="caixa">
        <dl class="linhas"><dt>${T("Referência", "Reference")}</dt><dd class="mono">${esc(c.loja_pedidos.referencia)}</dd>
          <dt>${T("Cliente", "Customer")}</dt><dd>${esc(c.loja_pedidos.email)}</dd>
          <dt>${T("Valor esperado", "Expected amount")}</dt><dd class="mono">${money(c.loja_pedidos.total_cent, c.loja_pedidos.moeda)}</dd>
          <dt>${T("Enviado", "Uploaded")}</dt><dd>${data(c.criado_em)}</dd></dl>
        <p class="nota">${T("Confira o valor, a referência e a data no extrato bancário antes de aprovar.", "Check the amount, reference and date on your bank statement before approving.")}</p>
        <div class="acoes" style="flex-direction:row;flex-wrap:wrap">
          <button class="btn sec peq" data-ver="${esc(c.caminho)}">${T("Ver comprovativo", "View proof")}</button>
          <button class="btn peq" data-aprovar="${esc(c.id)}">${T("Aprovar", "Approve")}</button>
          <input placeholder="${T("Motivo da rejeição", "Reason for rejection")}" data-motivo="${esc(c.id)}" style="max-width:260px">
          <button class="btn mau peq" data-rejeitar="${esc(c.id)}">${T("Rejeitar", "Reject")}</button>
        </div></div>`).join("") : `<p class="muted">${T("Não há pagamentos a rever.", "No payments to review.")}</p>`;
    $$("[data-ver]", el).forEach((b) => (b.onclick = async () => {
      const s = await sb.storage.from("loja-comprovativos").createSignedUrl(b.dataset.ver, 120);
      if (s.error) return toast(msg(s.error), true);
      window.open(s.data.signedUrl, "_blank", "noopener");
    }));
    $$("[data-aprovar]", el).forEach((b) => (b.onclick = async () => {
      b.disabled = true;
      const x = await sb.rpc("loja_admin_rever", { p_comprovativo: b.dataset.aprovar, p_aprovar: true });
      if (x.error) { toast(msg(x.error), true); b.disabled = false; return; }
      toast(T("Pagamento aprovado. O cliente já tem acesso.", "Payment approved. The customer now has access."));
      aRever(el);
    }));
    $$("[data-rejeitar]", el).forEach((b) => (b.onclick = async () => {
      const m = $(`[data-motivo="${b.dataset.rejeitar}"]`, el).value.trim();
      b.disabled = true;
      const x = await sb.rpc("loja_admin_rever", { p_comprovativo: b.dataset.rejeitar, p_aprovar: false, p_motivo: m });
      if (x.error) { toast(msg(x.error), true); b.disabled = false; return; }
      toast(T("Comprovativo rejeitado.", "Proof rejected."));
      aRever(el);
    }));
  }

  async function aPedidos(el) {
    await sb.rpc("loja_expirar");
    const r = await sb.from("loja_pedidos").select("id,referencia,email,canal,estado,total_cent,moeda,criado_em,pago_em,loja_itens(nome)").order("criado_em", { ascending: false }).limit(200);
    if (r.error) throw r.error;
    el.innerHTML = `<div class="tab-wrap"><table><thead><tr><th>${T("Referência", "Reference")}</th><th>${T("Cliente", "Customer")}</th><th>${T("Produto", "Product")}</th><th>${T("Canal", "Channel")}</th><th>${T("Estado", "Status")}</th><th class="num">Total</th><th></th></tr></thead><tbody>
      ${(r.data || []).map((o) => `<tr><td class="mono">${esc(o.referencia)}<br><span class="muted">${data(o.criado_em)}</span></td><td>${esc(o.email)}</td><td>${esc((o.loja_itens[0] || {}).nome)}</td>
        <td>${o.canal === "paystack" ? "Paystack" : T("Manual", "Manual")}</td><td>${estado(o.estado)}</td><td class="num">${money(o.total_cent, o.moeda)}</td>
        <td>${o.estado === "pago" ? `<button class="btn sec peq" data-reemb="${esc(o.id)}">${T("Registar reembolso", "Record refund")}</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="7" class="muted">${T("Sem pedidos.", "No orders.")}</td></tr>`}
      </tbody></table></div>
      <p class="nota">${T("Reembolsos: faça primeiro a devolução no Paystack (ou por transferência) e depois registe-a aqui. O acesso do cliente é retirado.", "Refunds: refund in Paystack (or by transfer) first, then record it here. The customer’s access is removed.")}</p>`;
    $$("[data-reemb]", el).forEach((b) => (b.onclick = async () => {
      const nota = window.prompt(T("Nota do reembolso (data, referência da devolução):", "Refund note (date, refund reference):"));
      if (!nota) return;
      const x = await sb.rpc("loja_admin_reembolsar", { p_pedido: b.dataset.reemb, p_nota: nota });
      if (x.error) return toast(msg(x.error), true);
      toast(T("Reembolso registado.", "Refund recorded."));
      aPedidos(el);
    }));
  }

  async function aProdutos(el, editar) {
    const [p, c] = await Promise.all([sb.from("loja_produtos").select("*").order("ordem"), sb.from("loja_categorias").select("*").order("ordem")]);
    if (p.error) throw p.error;
    const cats = c.data || [];
    if (editar !== undefined) return formProduto(el, editar ? p.data.find((x) => x.id === editar) : null, cats);
    el.innerHTML = `<p><button class="btn" id="novo">${T("Novo produto", "New product")}</button></p>
      <div class="tab-wrap"><table><thead><tr><th>${T("Produto", "Product")}</th><th>${T("Estado", "Status")}</th><th class="num">${T("Preço", "Price")}</th><th></th></tr></thead><tbody>
      ${(p.data || []).map((x) => `<tr><td><b>${esc(x.nome_pt)}</b><br><span class="muted mono">${esc(x.slug)}</span></td><td>${estado(x.estado)}</td><td class="num">${money(x.preco_cent)}</td>
        <td><button class="btn sec peq" data-ed="${esc(x.id)}">${T("Editar", "Edit")}</button> <a class="btn sec peq" href="${BASE}?p=${esc(x.slug)}" data-go="p=${esc(x.slug)}">${T("Ver", "View")}</a></td></tr>`).join("") || `<tr><td colspan="4" class="muted">${T("Ainda não há produtos.", "No products yet.")}</td></tr>`}
      </tbody></table></div>`;
    $("#novo").onclick = () => aProdutos(el, null);
    $$("[data-ed]", el).forEach((b) => (b.onclick = () => aProdutos(el, b.dataset.ed)));
  }

  async function formProduto(el, p, cats) {
    const x = p || { estado: "rascunho", tipo: "digital_download", preco_cent: 0, ordem: 0 };
    const fich = p ? (await sb.from("loja_ficheiros").select("*").eq("produto_id", p.id).order("criado_em")).data || [] : [];
    const opt = (v, l, s) => `<option value="${esc(v)}" ${s ? "selected" : ""}>${esc(l)}</option>`;
    el.innerHTML = `<form class="form" id="fp">
      <h2>${p ? T("Editar produto", "Edit product") : T("Novo produto", "New product")}</h2>
      <div class="duas"><label>${T("Nome (PT)", "Name (PT)")}<input id="nome_pt" required value="${esc(x.nome_pt)}"></label>
        <label>${T("Nome (EN)", "Name (EN)")}<input id="nome_en" required value="${esc(x.nome_en)}"></label></div>
      <div class="duas"><label>Slug (${T("endereço", "address")})<input id="slug" required pattern="[a-z0-9-]+" value="${esc(x.slug)}"></label>
        <label>${T("Preço em rands (ZAR)", "Price in rand (ZAR)")}<input id="preco" type="number" min="1" step="0.01" required value="${x.preco_cent ? (x.preco_cent / 100).toFixed(2) : ""}"></label></div>
      <div class="duas"><label>${T("Tipo", "Type")}<select id="tipo">${opt("digital_download", "Download", x.tipo === "digital_download")}${opt("business_kit", "Kit", x.tipo === "business_kit")}</select></label>
        <label>${T("Categoria", "Category")}<select id="categoria"><option value="">—</option>${cats.map((c) => opt(c.id, c.nome_pt, c.id === x.categoria_id)).join("")}</select></label></div>
      <div class="duas"><label>${T("Estado", "Status")}<select id="estado">${["rascunho", "publicado", "arquivado"].map((s) => opt(s, ESTADOS[s], x.estado === s)).join("")}</select></label>
        <label>${T("Ordem na loja", "Order in shop")}<input id="ordem" type="number" value="${esc(x.ordem)}"></label></div>
      <label>${T("Resumo (PT)", "Summary (PT)")}<input id="resumo_pt" value="${esc(x.resumo_pt)}"></label>
      <label>${T("Resumo (EN)", "Summary (EN)")}<input id="resumo_en" value="${esc(x.resumo_en)}"></label>
      <label>${T("Descrição (PT)", "Description (PT)")}<textarea id="descricao_pt">${esc(x.descricao_pt)}</textarea></label>
      <label>${T("Descrição (EN)", "Description (EN)")}<textarea id="descricao_en">${esc(x.descricao_en)}</textarea></label>
      <label>${T("Imagem (JPG, PNG ou WebP, até 5 MB)", "Image (JPG, PNG or WebP, up to 5 MB)")}<input id="imagem" type="file" accept="image/jpeg,image/png,image/webp"></label>
      ${x.imagem_url ? `<img src="${esc(x.imagem_url)}" alt="" style="max-width:240px;border-radius:8px">` : ""}
      <div class="acoes" style="flex-direction:row"><button class="btn" type="submit">${T("Guardar", "Save")}</button><button class="btn sec" type="button" id="voltar">${T("Voltar", "Back")}</button></div>
    </form>
    ${p ? `<div class="caixa" style="margin-top:20px;max-width:720px"><h3>${T("Ficheiros que o cliente descarrega", "Files the customer downloads")}</h3>
      ${fich.map((f) => `<p>📄 ${esc(f.nome)} <span class="muted">${f.bytes ? Math.round(f.bytes / 1024) + " KB" : ""}</span> <button class="btn sec peq" data-delf="${esc(f.id)}" data-cam="${esc(f.caminho)}">${T("Remover", "Remove")}</button></p>`).join("") || `<p class="muted">${T("Ainda sem ficheiros. Sem ficheiro, não publique o produto.", "No files yet. Don’t publish the product without a file.")}</p>`}
      <input type="file" id="novof"><p><button class="btn peq" id="subirf">${T("Carregar ficheiro", "Upload file")}</button></p></div>` : ""}`;
    $("#nome_pt").oninput = (e) => { if (!p) $("#slug").value = slugify(e.target.value); };
    $("#voltar").onclick = () => aProdutos(el);
    $("#fp").onsubmit = async (e) => {
      e.preventDefault();
      const b = e.target.querySelector("button[type=submit]"); b.disabled = true;
      try {
        const reg = {
          nome_pt: $("#nome_pt").value.trim(), nome_en: $("#nome_en").value.trim(), slug: slugify($("#slug").value),
          preco_cent: Math.round(parseFloat($("#preco").value) * 100), tipo: $("#tipo").value, categoria_id: $("#categoria").value || null,
          estado: $("#estado").value, ordem: parseInt($("#ordem").value || "0", 10),
          resumo_pt: $("#resumo_pt").value, resumo_en: $("#resumo_en").value, descricao_pt: $("#descricao_pt").value, descricao_en: $("#descricao_en").value,
          atualizado_em: new Date().toISOString(),
        };
        const img = $("#imagem").files[0];
        if (img) {
          const cam = `${reg.slug}/${Date.now()}-${img.name.replace(/[^\w.-]+/g, "_")}`;
          const up = await sb.storage.from("loja-imagens").upload(cam, img, { contentType: img.type });
          if (up.error) throw up.error;
          reg.imagem_url = sb.storage.from("loja-imagens").getPublicUrl(cam).data.publicUrl;
        }
        const r = p ? await sb.from("loja_produtos").update(reg).eq("id", p.id).select().single() : await sb.from("loja_produtos").insert(reg).select().single();
        if (r.error) throw r.error;
        toast(T("Produto guardado.", "Product saved."));
        formProduto(el, r.data, cats);
      } catch (er) { toast(msg(er), true); b.disabled = false; }
    };
    if (p) {
      $("#subirf").onclick = async (e) => {
        const f = $("#novof").files[0];
        if (!f) return;
        e.currentTarget.disabled = true;
        try {
          const cam = `${p.slug}/${f.name.replace(/[^\w.-]+/g, "_")}`;
          const up = await sb.storage.from("loja-ficheiros").upload(cam, f, { upsert: true, contentType: f.type || "application/octet-stream" });
          if (up.error) throw up.error;
          const r = await sb.from("loja_ficheiros").upsert({ produto_id: p.id, caminho: cam, nome: f.name, bytes: f.size }, { onConflict: "caminho" });
          if (r.error) throw r.error;
          toast(T("Ficheiro carregado.", "File uploaded."));
          formProduto(el, p, cats);
        } catch (er) { toast(msg(er), true); }
      };
      $$("[data-delf]", el).forEach((b) => (b.onclick = async () => {
        if (!window.confirm(T("Remover este ficheiro? Quem já comprou deixa de o poder descarregar.", "Remove this file? Customers who bought it will no longer be able to download it."))) return;
        await sb.storage.from("loja-ficheiros").remove([b.dataset.cam]);
        const r = await sb.from("loja_ficheiros").delete().eq("id", b.dataset.delf);
        if (r.error) return toast(msg(r.error), true);
        formProduto(el, p, cats);
      }));
    }
  }

  async function aCategorias(el) {
    const r = await sb.from("loja_categorias").select("*").order("ordem");
    if (r.error) throw r.error;
    el.innerHTML = `<div class="tab-wrap"><table><thead><tr><th>Slug</th><th>PT</th><th>EN</th><th>${T("Ordem", "Order")}</th><th></th></tr></thead><tbody>
      ${(r.data || []).map((c) => `<tr><td class="mono">${esc(c.slug)}</td><td>${esc(c.nome_pt)}</td><td>${esc(c.nome_en)}</td><td>${esc(c.ordem)}</td><td><button class="btn sec peq" data-delc="${esc(c.id)}">${T("Apagar", "Delete")}</button></td></tr>`).join("")}
      </tbody></table></div>
      <form class="form" id="fc" style="margin-top:16px"><h3>${T("Nova categoria", "New category")}</h3>
        <div class="duas"><label>${T("Nome (PT)", "Name (PT)")}<input id="c_pt" required></label><label>${T("Nome (EN)", "Name (EN)")}<input id="c_en" required></label></div>
        <div class="duas"><label>Slug<input id="c_slug" required pattern="[a-z0-9-]+"></label><label>${T("Ordem", "Order")}<input id="c_ord" type="number" value="0"></label></div>
        <button class="btn" type="submit">${T("Acrescentar", "Add")}</button></form>`;
    $("#c_pt").oninput = (e) => ($("#c_slug").value = slugify(e.target.value));
    $("#fc").onsubmit = async (e) => {
      e.preventDefault();
      const x = await sb.from("loja_categorias").insert({ nome_pt: $("#c_pt").value.trim(), nome_en: $("#c_en").value.trim(), slug: slugify($("#c_slug").value), ordem: parseInt($("#c_ord").value || "0", 10) });
      if (x.error) return toast(msg(x.error), true);
      aCategorias(el);
    };
    $$("[data-delc]", el).forEach((b) => (b.onclick = async () => {
      if (!window.confirm(T("Apagar esta categoria? Os produtos ficam sem categoria.", "Delete this category? Its products will have no category."))) return;
      const x = await sb.from("loja_categorias").delete().eq("id", b.dataset.delc);
      if (x.error) return toast(msg(x.error), true);
      aCategorias(el);
    }));
  }

  async function aDefinicoes(el) {
    st.defs = null;
    const d = await defs();
    el.innerHTML = `<form class="form" id="fd">
      <p class="muted">${T("Estas instruções aparecem ao cliente que escolhe pagar por transferência. Indique o banco, o titular, o número de conta, o SWIFT/BIC e peça para usar a referência do pedido.", "These instructions are shown to customers who choose bank transfer. Include bank, account holder, account number, SWIFT/BIC, and ask them to use the order reference.")}</p>
      <label>${T("Instruções de pagamento (PT)", "Payment instructions (PT)")}<textarea id="i_pt" rows="7">${esc(d.instrucoes_pt)}</textarea></label>
      <label>${T("Instruções de pagamento (EN)", "Payment instructions (EN)")}<textarea id="i_en" rows="7">${esc(d.instrucoes_en)}</textarea></label>
      <label>${T("Prazo para pagar (dias)", "Days to pay")}<input id="prazo" type="number" min="1" max="60" value="${esc(d.prazo_dias)}"></label>
      <button class="btn" type="submit">${T("Guardar", "Save")}</button></form>`;
    $("#fd").onsubmit = async (e) => {
      e.preventDefault();
      const x = await sb.from("loja_definicoes").update({ instrucoes_pt: $("#i_pt").value, instrucoes_en: $("#i_en").value, prazo_dias: parseInt($("#prazo").value, 10), atualizado_em: new Date().toISOString() }).eq("id", 1);
      if (x.error) return toast(msg(x.error), true);
      st.defs = null;
      toast(T("Definições guardadas.", "Settings saved."));
    };
  }

  // ---------- Arranque ----------
  async function iniciar() {
    const { data: s } = await sb.auth.getSession();
    st.user = (s.session && s.session.user) || null;
    if (st.user) st.admin = !!(await sb.rpc("loja_admin")).data;
    sb.auth.onAuthStateChange(async (ev, ses) => {
      if (ev === "SIGNED_OUT") { st.user = null; st.admin = false; route(); }
      if (ev === "SIGNED_IN" && (!st.user || st.user.id !== ses.user.id)) { st.user = ses.user; st.admin = !!(await sb.rpc("loja_admin")).data; route(); }
    });
    route();
  }
  iniciar();
})();
