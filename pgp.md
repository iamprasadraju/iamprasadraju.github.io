---
layout: page
layout_class: pgp-page
title: "Prasad Raju's Public Key"
nav_exclude: true
permalink: /pgp/
description: "Prasad Raju G's OpenPGP public key."
---

If you'd like to send me OpenPGP-encrypted messages, or verify a message I've signed, using PGP (Pretty Good Privacy) or GnuPG (GNU Privacy Guard), here's my public key. It's a 4096-bit RSA key, with userid Prasad Raju G &lt;gls.prasadraju@gmail.com&gt;.

<div class="pgp-key-actions">
  <button type="button" class="copy-pgp-key">Copy public key</button>
  <span class="copy-pgp-status" aria-live="polite"></span>
</div>

<pre class="pgp-key" id="pgp-key">{% include_relative assets/pgp/prasadraju.asc %}</pre>

<script>
  (function () {
    const button = document.querySelector('.copy-pgp-key');
    const key = document.getElementById('pgp-key');
    const status = document.querySelector('.copy-pgp-status');
    if (!button || !key) return;

    const text = key.textContent.trim() + '\n';

    function showCopied() {
      button.textContent = 'Copied';
      if (status) status.textContent = 'Public key copied to clipboard.';
      setTimeout(function () {
        button.textContent = 'Copy public key';
        if (status) status.textContent = '';
      }, 2000);
    }

    function fallbackCopy() {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '-1000px';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      showCopied();
    }

    button.addEventListener('click', function () {
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(showCopied).catch(fallbackCopy);
      } else {
        fallbackCopy();
      }
    });
  })();
</script>
