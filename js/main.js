(function () {
  "use strict";

  /* =========================================================
     SETTINGS: Supabase project (publishable key is safe for the browser).
     NEVER put the service_role / secret key in this file.
     ========================================================= */
  var SUPABASE_URL = "https://zscrlwmaztxqyztxagmy.supabase.co";
  var SUPABASE_ANON_KEY = "sb_publishable_2VM_eIyZtljmv0X5zEb5Yg_7XSXleMJ";
  var PHOTO_BUCKET = "member-photos";
  var PHOTO_SIZE = 600;          // stored square size in pixels
  var PHOTO_QUALITY = 0.85;      // JPEG quality
  var MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

  // ---------- Birthday celebration: show only until 28 Dec 2026 (IST) ----------
  (function hideCelebrationAfterEvent() {
    var section = document.getElementById("celebration");
    if (!section) return;
    var todayIST;
    try {
      todayIST = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit"
      }).format(new Date());
    } catch (err) {
      return; // if date can't be determined, keep section visible
    }
    // Dates are YYYY-MM-DD strings, so string comparison works.
    if (todayIST > "2026-12-28") {
      section.parentNode.removeChild(section);
      var heroLink = document.querySelector('.hero a[href="#celebration"]');
      if (heroLink) heroLink.parentNode.removeChild(heroLink);
    }
  })();

  // ---------- Scroll reveal ----------
  var revealEls = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    revealEls.forEach(function (el) { io.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add("visible"); });
  }

  // ---------- Registration form ----------
  var form = document.getElementById("memberForm");
  if (!form) return;

  function $(id) { return document.getElementById(id); }

  var fullName = $("fullName");
  var dobDay = $("dobDay");
  var dobMonth = $("dobMonth");
  var dobYear = $("dobYear");
  var mobile = $("mobile");
  var consent = $("consent");
  var galleryInput = $("galleryInput");
  var cameraBtn = $("cameraBtn");
  var cameraWrap = $("cameraWrap");
  var video = $("video");
  var captureBtn = $("captureBtn");
  var photoCanvas = $("photoCanvas");
  var photoPreview = $("photoPreview");
  var removePhotoBtn = $("removePhotoBtn");
  var submitBtn = $("submitBtn");
  var formMsg = $("formMsg");
  var memberCountBox = $("memberCountBox");
  var memberCountEl = $("memberCount");

  var photoBlob = null;
  var stream = null;
  var client = null;

  // ----- Supabase client -----
  if (window.supabase && SUPABASE_URL && SUPABASE_ANON_KEY) {
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  } else {
    submitBtn.disabled = true;
    showMsg("Registration is being set up. Please try again later.", "error");
  }

  // ----- Date of birth dropdowns (easy to use on mobile and desktop) -----
  function addOption(select, value, text) {
    var opt = document.createElement("option");
    opt.value = value;
    opt.textContent = text;
    select.appendChild(opt);
  }
  function pad(n) { return n < 10 ? "0" + n : String(n); }

  addOption(dobDay, "", "Day");
  for (var d = 1; d <= 31; d++) addOption(dobDay, pad(d), String(d));

  addOption(dobMonth, "", "Month");
  var monthNames = ["January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"];
  monthNames.forEach(function (name, i) { addOption(dobMonth, pad(i + 1), name); });

  addOption(dobYear, "", "Year");
  var thisYear = new Date().getFullYear();
  for (var y = thisYear; y >= 1920; y--) addOption(dobYear, String(y), String(y));

  // ----- Helpers -----
  function showMsg(text, type) {
    formMsg.textContent = text;
    formMsg.className = "form-note" + (type ? " " + type : "");
  }

  function stopCamera() {
    if (stream) {
      stream.getTracks().forEach(function (t) { t.stop(); });
      stream = null;
    }
    video.srcObject = null;
    cameraWrap.hidden = true;
  }

  function setPhotoBlob(blob) {
    photoBlob = blob;
    photoPreview.src = URL.createObjectURL(blob);
    photoPreview.hidden = false;
    removePhotoBtn.hidden = false;
  }

  function clearPhoto() {
    photoBlob = null;
    photoPreview.hidden = true;
    photoPreview.removeAttribute("src");
    removePhotoBtn.hidden = true;
    galleryInput.value = "";
  }

  // Crop to a centred square, resize, and compress to JPEG
  function processImage(source, width, height) {
    var size = Math.min(width, height);
    var sx = (width - size) / 2;
    var sy = (height - size) / 2;
    photoCanvas.width = PHOTO_SIZE;
    photoCanvas.height = PHOTO_SIZE;
    var ctx = photoCanvas.getContext("2d");
    ctx.drawImage(source, sx, sy, size, size, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
    photoCanvas.toBlob(function (blob) {
      if (!blob) {
        showMsg("Could not process this photo. Please try another one.", "error");
        return;
      }
      setPhotoBlob(blob);
      showMsg("", "");
    }, "image/jpeg", PHOTO_QUALITY);
  }

  // ----- Photo: choose from gallery -----
  galleryInput.addEventListener("change", function (e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    if (!/^image\//.test(file.type)) {
      showMsg("Please choose an image file.", "error");
      galleryInput.value = "";
      return;
    }
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      processImage(img, img.naturalWidth, img.naturalHeight);
      URL.revokeObjectURL(url);
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      showMsg("This image could not be opened. Please try another one.", "error");
    };
    img.src = url;
  });

  // ----- Photo: camera -----
  cameraBtn.addEventListener("click", function () {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showMsg("Camera is not supported on this browser. Please choose a photo instead.", "error");
      return;
    }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false })
      .then(function (s) {
        stream = s;
        video.srcObject = s;
        cameraWrap.hidden = false;
        showMsg("Camera started. Click Capture Photo.", "");
      })
      .catch(function () {
        showMsg("Camera permission was not allowed. Please choose a photo instead.", "error");
      });
  });

  captureBtn.addEventListener("click", function () {
    if (!stream || !video.videoWidth) return;
    processImage(video, video.videoWidth, video.videoHeight);
    stopCamera();
  });

  removePhotoBtn.addEventListener("click", function () {
    clearPhoto();
    showMsg("", "");
  });

  // ----- Validation -----
  function validate() {
    var name = fullName.value.trim();
    if (name.length < 3) return "Please enter your full name (at least 3 characters).";

    if (!dobDay.value || !dobMonth.value || !dobYear.value) return "Please select your date of birth.";
    var y = parseInt(dobYear.value, 10);
    var m = parseInt(dobMonth.value, 10);
    var dd = parseInt(dobDay.value, 10);
    var date = new Date(y, m - 1, dd);
    if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== dd) {
      return "The date of birth is not valid. Please check day, month and year.";
    }
    if (date > new Date()) return "Date of birth cannot be in the future.";

    if (!/^[6-9]\d{9}$/.test(mobile.value.trim())) {
      return "Please enter a valid 10-digit mobile number.";
    }

    if (!photoBlob) return "Please add your photo (use camera or choose from gallery).";
    if (photoBlob.size > MAX_UPLOAD_BYTES) return "Photo is too large. Please choose a smaller photo.";

    if (!consent.checked) return "Please tick the consent box to continue.";
    return null;
  }

  function friendlyError(err) {
    var msg = (err && err.message) || "";
    if ((err && err.code === "23505") || /duplicate|unique/i.test(msg)) {
      return "This mobile number is already registered.";
    }
    if (/too large|size/i.test(msg)) {
      return "Photo is too large. Please choose a smaller photo.";
    }
    return "Could not save your registration right now. Please try again, or contact us by email.";
  }

  // ----- Member count (shown automatically on the page) -----
  function refreshMemberCount() {
    if (!client) return;
    client.rpc("member_count").then(function (res) {
      if (res.error || res.data === null || res.data === undefined) return;
      memberCountEl.textContent = String(res.data);
      memberCountBox.hidden = false;
    });
  }

  // =====================================================
  // Membership ID card (corporate style, drawn on canvas)
  // =====================================================
  var RATAN_IMAGE = "images/d07ffa98-9973-496e-ab8e-438bff4157fc.png";
  var idResult = $("idResult");
  var idCanvas = $("idCanvas");
  var downloadIdBtn = $("downloadIdBtn");
  var memberIdText = $("memberIdText");
  var cardFileName = "RTSS-ID";

  function loadImage(src) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = src;
    });
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // Crop an image to fill a box (like CSS object-fit: cover)
  function drawCover(ctx, img, x, y, w, h, focusY) {
    var scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    var sw = w / scale;
    var sh = h / scale;
    var sx = (img.naturalWidth - sw) / 2;
    var sy = (img.naturalHeight - sh) * (focusY || 0.5);
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  // Shrink font size until the text fits the width
  function fitText(ctx, text, maxWidth, weight, startPx, family) {
    var px = startPx;
    ctx.font = weight + " " + px + "px " + family;
    while (ctx.measureText(text).width > maxWidth && px > 14) {
      px -= 2;
      ctx.font = weight + " " + px + "px " + family;
    }
  }

  // Text with letter spacing (works in every browser). Set ctx.font first.
  function spacedText(ctx, text, x, y, spacing, align) {
    var widths = [], total = 0, i;
    for (i = 0; i < text.length; i++) {
      widths.push(ctx.measureText(text.charAt(i)).width);
      total += widths[i];
    }
    total += spacing * (text.length - 1);
    var startX = x;
    if (align === "center") startX = x - total / 2;
    if (align === "right") startX = x - total;
    ctx.textAlign = "left";
    var cx = startX;
    for (i = 0; i < text.length; i++) {
      ctx.fillText(text.charAt(i), cx, y);
      cx += widths[i] + spacing;
    }
  }

  function goldRule(ctx, x1, x2, y, alpha) {
    ctx.strokeStyle = "rgba(212,175,55," + (alpha || 0.6) + ")";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();
  }

  // Label (gold, spaced caps) with a bold white value under it
  function drawField(ctx, label, value, x, y, valueFont) {
    ctx.font = "700 12px Inter, sans-serif";
    ctx.fillStyle = "#ffd76a";
    spacedText(ctx, label, x, y, 2, "left");
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.font = valueFont;
    ctx.fillText(value, x, y + 36);
  }

  function todayDisplay() {
    var d = new Date();
    return pad(d.getDate()) + "-" + pad(d.getMonth() + 1) + "-" + d.getFullYear();
  }

  // Small gold line icons for the detail rows
  function drawCardIcon(ctx, type, cx, cy, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    if (type === "name") {
      ctx.beginPath(); ctx.arc(cx, cy - 4, 4.5, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy + 12, 9, Math.PI, Math.PI * 2); ctx.stroke();
    } else if (type === "calendar") {
      roundRect(ctx, cx - 9, cy - 8, 18, 17, 3); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 9, cy - 2); ctx.lineTo(cx + 9, cy - 2);
      ctx.moveTo(cx - 4, cy - 12); ctx.lineTo(cx - 4, cy - 8);
      ctx.moveTo(cx + 4, cy - 12); ctx.lineTo(cx + 4, cy - 8);
      ctx.stroke();
    } else if (type === "phone") {
      roundRect(ctx, cx - 6, cy - 11, 12, 22, 3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx - 2, cy + 7); ctx.lineTo(cx + 2, cy + 7); ctx.stroke();
    } else if (type === "group") {
      ctx.beginPath(); ctx.arc(cx - 4, cy - 4, 3.5, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx + 5, cy - 3, 3, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx - 4, cy + 12, 7, Math.PI, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx + 5, cy + 11, 6, Math.PI, Math.PI * 2); ctx.stroke();
    } else { // check
      ctx.beginPath(); ctx.arc(cx, cy, 10, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 5, cy); ctx.lineTo(cx - 1, cy + 4); ctx.lineTo(cx + 6, cy - 4);
      ctx.stroke();
    }
  }

  // Draw an image inside a box, keeping its proportions
  function drawContain(ctx, img, x, y, w, h) {
    var scale = Math.min(w / img.naturalWidth, h / img.naturalHeight);
    var dw = img.naturalWidth * scale, dh = img.naturalHeight * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }

  // The template's outside area is a grey/white checker pattern or black.
  // Make only that outside area transparent (flood fill from the edges; the gold border stops it).
  function removeOuterBlack(img, w, h) {
    var off = document.createElement("canvas");
    off.width = w;
    off.height = h;
    var octx = off.getContext("2d");
    octx.drawImage(img, 0, 0, w, h);
    var data = octx.getImageData(0, 0, w, h);
    var px = data.data;
    var seen = new Uint8Array(w * h);
    var stack = [];

    // Neutral (grey, white or black) pixels only, so the gold border stops the fill
    function isBlack(i) {
      var k = i * 4;
      var mx = Math.max(px[k], px[k + 1], px[k + 2]);
      var mn = Math.min(px[k], px[k + 1], px[k + 2]);
      return mx - mn < 30;
    }
    function push(i) {
      if (!seen[i] && isBlack(i)) {
        seen[i] = 1;
        stack.push(i);
      }
    }
    for (var x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (var y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }

    while (stack.length) {
      var i = stack.pop();
      px[i * 4 + 3] = 0;
      if (i % w > 0) push(i - 1);
      if (i % w < w - 1) push(i + 1);
      if (i >= w) push(i - w);
      if (i < w * (h - 1)) push(i + w);
    }
    octx.putImageData(data, 0, 0);
    return off;
  }

  // ID card design = images/template.png (1501 x 977). Only the member's
  // details are drawn on top of it, at the positions below.
  var CARD_W = 1501, CARD_H = 977;
  var CARD_LAYOUT = {
    name:       { x: 657, y: 353, maxW: 340, size: 40 },
    dob:        { x: 657, y: 447 },
    mobile:     { x: 657, y: 534 },
    membership: { x: 657, y: 624 },
    issued:     { x: 657, y: 712 },
    photo:      { x: 1104, y: 270, w: 308, h: 299 },   // measured white area of the photo frame
    memberId:   { cx: 1259, y: 666, size: 30 },
    qr:         { x: 1193, y: 718, size: 116 }
  };

  async function drawMembershipCard(data) {
    var FONT = "Arial, Helvetica, sans-serif";
    var W = CARD_W, H = CARD_H;
    var L = CARD_LAYOUT;
    var ctx = idCanvas.getContext("2d");

    if (document.fonts && document.fonts.load) {
      try { await document.fonts.load("700 40px Arial"); } catch (e) { /* fallback fonts */ }
    }

    idCanvas.width = W * 2;
    idCanvas.height = H * 2;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // 1. The design itself
    var tpl = await loadImage("images/template.png");
    if (tpl) {
      ctx.drawImage(removeOuterBlack(tpl, W * 2, H * 2), 0, 0, W, H);
    } else {
      ctx.fillStyle = "#0a2a5e";
      ctx.fillRect(0, 0, W, H);
    }

    // 2. Member photo (inside the template's photo frame)
    var P = L.photo;
    ctx.save();
    roundRect(ctx, P.x, P.y, P.w, P.h, 6);
    ctx.clip();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(P.x, P.y, P.w, P.h);
    if (data.photoBlob) {
      var photoUrl = URL.createObjectURL(data.photoBlob);
      var pimg = await loadImage(photoUrl);
      if (pimg) drawCover(ctx, pimg, P.x, P.y, P.w, P.h, 0.3);
      URL.revokeObjectURL(photoUrl);
    }
    ctx.restore();

    // 3. Member details
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    fitText(ctx, data.name, L.name.maxW, "700", L.name.size, FONT);
    ctx.fillText(data.name, L.name.x, L.name.y);

    ctx.font = "700 27px " + FONT;
    ctx.fillText(data.dob, L.dob.x, L.dob.y);
    ctx.fillText("+91 " + data.mobile, L.mobile.x, L.mobile.y);
    ctx.fillText("Active", L.membership.x, L.membership.y);
    ctx.fillText(todayDisplay(), L.issued.x, L.issued.y);

    // 4. Member ID
    ctx.textAlign = "center";
    ctx.font = "700 " + L.memberId.size + "px " + FONT;
    ctx.fillText(data.memberId, L.memberId.cx, L.memberId.y);

    // 5. QR code to the website (optional: needs the qrcode library)
    if (typeof qrcode === "function") {
      try {
        var qr = qrcode(0, "M");
        qr.addData("https://sriratantatasevasamithi.org");
        qr.make();
        var n = qr.getModuleCount();
        var QS = L.qr.size, qx = L.qr.x, qy = L.qr.y, cell = (QS - 8) / n;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(qx, qy, QS, QS);
        ctx.fillStyle = "#071a33";
        for (var r = 0; r < n; r++) {
          for (var c = 0; c < n; c++) {
            if (qr.isDark(r, c)) {
              ctx.fillRect(qx + 4 + c * cell, qy + 4 + r * cell, cell + 0.4, cell + 0.4);
            }
          }
        }
      } catch (e) { /* QR is optional */ }
    }
  }

  async function showIdCard(data) {
    await drawMembershipCard(data);
    cardFileName = "RTSS-ID-" + data.memberId;
    memberIdText.textContent = data.memberId;
    idResult.hidden = false;
    idResult.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  // Download the card as a PDF sized like a standard ID card (85.6 mm wide, same ratio as the template)
  downloadIdBtn.addEventListener("click", function () {
    var jsPDFlib = window.jspdf && window.jspdf.jsPDF;
    var imageData = idCanvas.toDataURL("image/jpeg", 0.95);
    if (!jsPDFlib) {
      var link = document.createElement("a");
      link.href = idCanvas.toDataURL("image/png");
      link.download = cardFileName + ".png";
      document.body.appendChild(link);
      link.click();
      link.remove();
      return;
    }
    var pdf = new jsPDFlib({ orientation: "landscape", unit: "mm", format: [85.6, 85.6 * 977 / 1501] });
    pdf.addImage(imageData, "JPEG", 0, 0, 85.6, 85.6 * 977 / 1501);
    pdf.save(cardFileName + ".pdf");
  });

  // ----- Submit -----
  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!client) {
      showMsg("Registration is being set up. Please try again later.", "error");
      return;
    }

    var problem = validate();
    if (problem) {
      showMsg(problem, "error");
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "Submitting...";
    showMsg("Submitting your registration. Please wait.", "");

    var id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
    var photoPath = id + ".jpg";
    var dob = dobYear.value + "-" + pad(parseInt(dobMonth.value, 10)) + "-" + pad(parseInt(dobDay.value, 10));

    try {
      // 1) Upload photo to the private bucket
      var up = await client.storage.from(PHOTO_BUCKET).upload(photoPath, photoBlob, {
        contentType: "image/jpeg",
        upsert: false
      });
      if (up.error) throw up.error;

      // 2) Save member details. The server creates the next sequential ID (RTSS-26-0001, 0002, ...)
      var rpc = await client.rpc("register_member", {
        p_id: id,
        p_full_name: fullName.value.trim(),
        p_dob: dob,
        p_mobile: mobile.value.trim(),
        p_photo_path: photoPath
      });
      if (rpc.error) throw rpc.error;
      var memberId = rpc.data;

      // 3) Keep card details before the form is cleared
      var cardData = {
        name: fullName.value.trim(),
        dob: pad(parseInt(dobDay.value, 10)) + "-" + pad(parseInt(dobMonth.value, 10)) + "-" + dobYear.value,
        mobile: mobile.value.trim(),
        memberId: memberId,
        photoBlob: photoBlob
      };

      // 4) Success message, reset the form, show the ID card, update count
      form.reset();
      clearPhoto();
      stopCamera();
      showMsg("Welcome to Sri Ratan Tata Seva Samithi! Your membership ID card is ready below.", "success");
      refreshMemberCount();
      try {
        await showIdCard(cardData);
      } catch (cardErr) {
        showMsg("Your registration is saved. The ID card could not be shown here, please contact us by email.", "error");
      }
    } catch (err) {
      showMsg(friendlyError(err), "error");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Submit Registration";
    }
  });

  // Show the current count when the page loads
  refreshMemberCount();
})();
