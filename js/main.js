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

  async function drawMembershipCard(data) {
    var FONT = "Arial, Helvetica, sans-serif";
    var GOLD = "#d4af37";
    var GOLD_BRIGHT = "#ffd76a";
    var GOLD_DARK = "#9a7419";
    var NAVY = "#071a33";
    var NAVY_TEXT = "#0b2a52";
    var W = 1012, H = 638; // card layout units (exported at 2x)
    var ctx = idCanvas.getContext("2d");

    if (document.fonts && document.fonts.load) {
      try { await document.fonts.load("700 40px Arial"); } catch (e) { /* fallback fonts */ }
    }

    function goldGrad(x0, y0, x1, y1) {
      var g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, "#b8912a");
      g.addColorStop(0.5, GOLD_BRIGHT);
      g.addColorStop(1, "#c9a227");
      return g;
    }

    // The curve between the white header and the blue body
    function bodyPath() {
      ctx.beginPath();
      ctx.moveTo(0, 150);
      ctx.bezierCurveTo(W * 0.35, 196, W * 0.68, 108, W, 146);
      ctx.lineTo(W, H);
      ctx.lineTo(0, H);
      ctx.closePath();
    }

    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, W, H);

    ctx.save();
    roundRect(ctx, 0, 0, W, H, 26);
    ctx.clip();

    // 1. White header background
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);

    // 2. Blue body with soft glow and swooshes
    ctx.save();
    bodyPath();
    ctx.clip();
    var bodyG = ctx.createLinearGradient(0, 150, W, H);
    bodyG.addColorStop(0, "#0d3a7a");
    bodyG.addColorStop(0.55, "#0a2a5e");
    bodyG.addColorStop(1, "#061a3d");
    ctx.fillStyle = bodyG;
    ctx.fillRect(0, 0, W, H);

    var glow = ctx.createRadialGradient(240, 340, 20, 240, 340, 320);
    glow.addColorStop(0, "rgba(77,143,224,0.35)");
    glow.addColorStop(1, "rgba(77,143,224,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = "rgba(120,170,240,0.22)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(380, 640);
    ctx.bezierCurveTo(560, 520, 760, 610, 1020, 500);
    ctx.stroke();
    ctx.strokeStyle = "rgba(120,170,240,0.14)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(300, 640);
    ctx.bezierCurveTo(520, 560, 800, 640, 1020, 540);
    ctx.stroke();
    ctx.restore();

    // 3. Gold edge along the header/body curve
    var edgeG = ctx.createLinearGradient(0, 0, W, 0);
    edgeG.addColorStop(0, GOLD_DARK);
    edgeG.addColorStop(0.5, GOLD_BRIGHT);
    edgeG.addColorStop(1, GOLD);
    ctx.beginPath();
    ctx.moveTo(0, 150);
    ctx.bezierCurveTo(W * 0.35, 196, W * 0.68, 108, W, 146);
    ctx.strokeStyle = edgeG;
    ctx.lineWidth = 3;
    ctx.stroke();

    // 4. White footer strip with gold top line
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 574, W, H - 574);
    ctx.fillStyle = edgeG;
    ctx.fillRect(0, 572, W, 2.5);

    // 5. Header: RT seal, tricolour swoosh, title, membership pill
    // Top-left logo: images/ratan-logo.png (falls back to the RT seal if missing)
    var logoImg = await loadImage("images/ratan-logo.png");
    if (logoImg) {
      drawContain(ctx, logoImg, 36, 14, 150, 104);
    } else {
      ctx.beginPath();
      ctx.arc(100, 72, 44, 0, Math.PI * 2);
      ctx.fillStyle = NAVY;
      ctx.fill();
      ctx.strokeStyle = GOLD_BRIGHT;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(100, 72, 37, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,215,106,0.45)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.fillStyle = GOLD_BRIGHT;
      ctx.font = "700 30px " + FONT;
      ctx.fillText("RT", 100, 82);
    }

    // Symbol under the logo: images/india-symbol.png (falls back to the tricolour swoosh)
    var symbolImg = await loadImage("images/india-symbol.png");
    if (symbolImg) {
      drawContain(ctx, symbolImg, 40, 120, 140, 36);
    } else {
      [["#ff9933", 0], ["#c9d3e0", 5], ["#138808", 10]].forEach(function (w) {
        ctx.beginPath();
        ctx.moveTo(44, 120 + w[1]);
        ctx.bezierCurveTo(90, 106 + w[1], 124, 138 + w[1], 178, 114 + w[1]);
        ctx.strokeStyle = w[0];
        ctx.lineWidth = 4;
        ctx.stroke();
      });
    }

    ctx.beginPath();
    ctx.moveTo(206, 30);
    ctx.lineTo(206, 124);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = NAVY_TEXT;
    fitText(ctx, "SRI RATAN TATA", 540, "700", 54, FONT);
    ctx.fillText("SRI RATAN TATA", 230, 74);

    ctx.font = "700 36px " + FONT;
    ctx.fillStyle = NAVY_TEXT;
    spacedText(ctx, "SEVA SAMITHI", 230, 116, 6, "left");

    roundRect(ctx, 230, 124, 470, 28, 14);
    ctx.fillStyle = goldGrad(230, 124, 700, 152);
    ctx.fill();
    ctx.font = "700 15px " + FONT;
    ctx.fillStyle = NAVY;
    spacedText(ctx, "MEMBERSHIP IDENTITY CARD", 465, 143, 3, "center");

    // 6. Left: Ratan Tata portrait with quote
    var LX = 44, LY = 176, LW = 270, LH = 312;
    var ratan = await loadImage(RATAN_IMAGE);
    ctx.save();
    roundRect(ctx, LX, LY, LW, LH, 16);
    ctx.clip();
    if (ratan) {
      drawCover(ctx, ratan, LX, LY, LW, LH, 0.1);
    } else {
      ctx.fillStyle = "#13305a";
      ctx.fillRect(LX, LY, LW, LH);
    }
    var shade = ctx.createLinearGradient(0, LY + LH * 0.55, 0, LY + LH);
    shade.addColorStop(0, "rgba(6,26,61,0)");
    shade.addColorStop(1, "rgba(6,26,61,0.85)");
    ctx.fillStyle = shade;
    ctx.fillRect(LX, LY, LW, LH);
    ctx.restore();
    roundRect(ctx, LX, LY, LW, LH, 16);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.font = "italic 700 15px " + FONT;
    ctx.fillStyle = GOLD_BRIGHT;
    ctx.fillText("\u201CIn the Service of Society,", 56, 516);
    ctx.fillText("Inspired by Ratan Tata.\u201D", 56, 538);

    // 7. Middle: detail rows with icons
    ctx.beginPath();
    ctx.moveTo(690, 186);
    ctx.lineTo(690, 472);
    ctx.strokeStyle = "rgba(212,175,55,0.5)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    var RX = 398;
    var rows = [
      ["MEMBER NAME", data.name, "name"],
      ["DATE OF BIRTH", data.dob, "calendar"],
      ["MOBILE NUMBER", "+91 " + data.mobile, "phone"],
      ["MEMBERSHIP", "Active", "group"],
      ["ISSUED ON", todayDisplay(), "check"]
    ];
    rows.forEach(function (row, i) {
      var labelY = 204 + i * 60;
      drawCardIcon(ctx, row[2], 368, labelY + 14, GOLD_BRIGHT);

      ctx.textAlign = "left";
      ctx.font = "700 12px " + FONT;
      ctx.fillStyle = GOLD_BRIGHT;
      spacedText(ctx, row[0], RX, labelY, 2, "left");

      ctx.fillStyle = "#ffffff";
      if (i === 0) {
        fitText(ctx, row[1], 274, "700", 30, FONT);
      } else {
        ctx.font = "700 24px " + FONT;
      }
      ctx.fillText(row[1], RX, labelY + 30);

      if (i < rows.length - 1) {
        goldRule(ctx, 376, 672, labelY + 46, 0.35);
      }
    });

    // 8. Right: member photo, MEMBER ID, QR code
    var PX = 716, PY = 176, PS = 212;
    var cx = PX + PS / 2;
    roundRect(ctx, PX - 6, PY - 6, PS + 12, PS + 12, 18);
    ctx.fillStyle = goldGrad(PX, PY, PX + PS, PY + PS);
    ctx.fill();
    ctx.save();
    roundRect(ctx, PX, PY, PS, PS, 14);
    ctx.clip();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(PX, PY, PS, PS);
    if (data.photoBlob) {
      var photoUrl = URL.createObjectURL(data.photoBlob);
      var pimg = await loadImage(photoUrl);
      if (pimg) drawCover(ctx, pimg, PX, PY, PS, PS, 0.3);
      URL.revokeObjectURL(photoUrl);
    }
    ctx.restore();

    // Member ID box first, then the gold "MEMBER ID" tab on its top edge
    roundRect(ctx, PX - 10, 432, PS + 20, 52, 10);
    ctx.fillStyle = NAVY;
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    fitText(ctx, data.memberId, PS + 8, "700", 26, FONT);
    ctx.textAlign = "center";
    ctx.fillText(data.memberId, cx, 466);

    roundRect(ctx, cx - 70, 420, 140, 22, 11);
    ctx.fillStyle = goldGrad(cx - 70, 420, cx + 70, 442);
    ctx.fill();
    ctx.font = "700 11px " + FONT;
    ctx.fillStyle = NAVY;
    spacedText(ctx, "MEMBER ID", cx, 435, 2.5, "center");

    if (typeof qrcode === "function") {
      try {
        var qr = qrcode(0, "M");
        qr.addData("https://sriratantatasevasamithi.org");
        qr.make();
        var n = qr.getModuleCount();
        var QS = 70, qx = cx - QS / 2, qy = 494, cell = (QS - 8) / n;
        roundRect(ctx, qx, qy, QS, QS, 6);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.fillStyle = NAVY;
        for (var r = 0; r < n; r++) {
          for (var c = 0; c < n; c++) {
            if (qr.isDark(r, c)) {
              ctx.fillRect(qx + 4 + c * cell, qy + 4 + r * cell, cell + 0.4, cell + 0.4);
            }
          }
        }
      } catch (e) { /* QR is optional */ }
    }

    // 9. Footer: website, credit, gold tagline band
    ctx.beginPath();
    ctx.arc(66, 600, 9, 0, Math.PI * 2);
    ctx.strokeStyle = NAVY;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(66, 600, 4, 9, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(57, 600); ctx.lineTo(75, 600);
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.font = "700 18px " + FONT;
    ctx.fillStyle = NAVY_TEXT;
    ctx.fillText("sriratantatasevasamithi.org", 84, 606);

    ctx.font = "700 12px " + FONT;
    ctx.fillStyle = GOLD_DARK;
    spacedText(ctx, "Designed by NTS Technologies, Tirupati", 84, 628, 0.3, "left");

    ctx.beginPath();
    ctx.moveTo(612, 584);
    ctx.lineTo(W - 18, 584);
    ctx.lineTo(W - 34, 630);
    ctx.lineTo(596, 630);
    ctx.closePath();
    ctx.fillStyle = goldGrad(596, 584, W - 18, 630);
    ctx.fill();
    ctx.textAlign = "center";
    ctx.font = "italic 700 13px " + FONT;
    ctx.fillStyle = NAVY;
    ctx.fillText("A Social Service Initiative", 790, 602);
    ctx.fillText("Inspired by Ratan Tata", 790, 620);

    ctx.restore();

    // 10. Outer gold frame
    roundRect(ctx, 6, 6, W - 12, H - 12, 22);
    ctx.strokeStyle = edgeG;
    ctx.lineWidth = 5;
    ctx.stroke();
    roundRect(ctx, 15, 15, W - 30, H - 30, 16);
    ctx.strokeStyle = "rgba(212,175,55,0.6)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  async function showIdCard(data) {
    await drawMembershipCard(data);
    cardFileName = "RTSS-ID-" + data.memberId;
    memberIdText.textContent = data.memberId;
    idResult.hidden = false;
    idResult.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  // Download the card as a PDF sized like a standard ID card (85.6 x 54 mm)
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
    var pdf = new jsPDFlib({ orientation: "landscape", unit: "mm", format: [85.6, 54] });
    pdf.addImage(imageData, "JPEG", 0, 0, 85.6, 54);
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
