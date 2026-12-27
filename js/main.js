(function () {
  "use strict";

  /* =========================================================
     SETTINGS: paste your Supabase values here (only these 2 lines)
     - Project URL and anon/publishable key from Supabase
       (Project Settings -> API). NEVER paste the service_role key.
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

  var photoBlob = null;
  var stream = null;
  var client = null;

  // ----- Supabase client (only when configured) -----
  var configured = SUPABASE_URL.indexOf("PASTE_") !== 0 && SUPABASE_ANON_KEY.indexOf("PASTE_") !== 0;
  if (configured && window.supabase) {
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

  // ----- Membership ID card -----
  var RATAN_IMAGE = "images/d07ffa98-9973-496e-ab8e-438bff4157fc.png";
  var idResult = $("idResult");
  var idCanvas = $("idCanvas");
  var downloadIdBtn = $("downloadIdBtn");
  var memberIdText = $("memberIdText");
  var cardFileName = "RTSS-ID";

  // Membership ID like RTSS-26-7K3M9Q (no 0/O/1/I to avoid confusion)
  function makeMemberId() {
    var chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    var bytes = new Uint32Array(6);
    window.crypto.getRandomValues(bytes);
    var code = "";
    for (var i = 0; i < 6; i++) code += chars.charAt(bytes[i] % chars.length);
    return "RTSS-" + String(new Date().getFullYear()).slice(2) + "-" + code;
  }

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

  function drawField(ctx, label, value, x, y, valueFont) {
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.font = "600 13px Inter, sans-serif";
    ctx.fillText(label, x, y);
    ctx.fillStyle = "#ffffff";
    ctx.font = valueFont;
    ctx.fillText(value, x, y + 34);
  }

  function todayDisplay() {
    var d = new Date();
    return pad(d.getDate()) + "-" + pad(d.getMonth() + 1) + "-" + d.getFullYear();
  }

  async function drawMembershipCard(data) {
    var HEAD = "Montserrat, Inter, sans-serif";
    var BODY = "Inter, sans-serif";
    var W = 1012, H = 638; // card layout units (exported at 2x)
    var ctx = idCanvas.getContext("2d");

    if (document.fonts && document.fonts.load) {
      try {
        await document.fonts.load("700 40px Montserrat");
        await document.fonts.load("500 16px Inter");
      } catch (e) { /* use fallback fonts */ }
    }

    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // Background
    var bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#071a33");
    bg.addColorStop(0.55, "#0b2a52");
    bg.addColorStop(1, "#0f3d7a");
    roundRect(ctx, 0, 0, W, H, 28);
    ctx.fillStyle = bg;
    ctx.fill();

    var glow = ctx.createRadialGradient(W, H, 0, W, H, 520);
    glow.addColorStop(0, "rgba(212,175,55,0.18)");
    glow.addColorStop(1, "rgba(212,175,55,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Gold frame
    roundRect(ctx, 16, 16, W - 32, H - 32, 20);
    ctx.strokeStyle = "#d4af37";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Left panel: Ratan Tata portrait
    var LX = 40, LY = 40, LW = 330, LH = 400;
    var ratan = await loadImage(RATAN_IMAGE);
    ctx.save();
    roundRect(ctx, LX, LY, LW, LH, 18);
    ctx.clip();
    if (ratan) {
      drawCover(ctx, ratan, LX, LY, LW, LH, 0.12);
    } else {
      ctx.fillStyle = "#13305a";
      ctx.fillRect(LX, LY, LW, LH);
    }
    var shade = ctx.createLinearGradient(0, LY + LH * 0.5, 0, LY + LH);
    shade.addColorStop(0, "rgba(7,26,51,0)");
    shade.addColorStop(1, "rgba(7,26,51,0.9)");
    ctx.fillStyle = shade;
    ctx.fillRect(LX, LY, LW, LH);
    ctx.restore();
    roundRect(ctx, LX, LY, LW, LH, 18);
    ctx.strokeStyle = "#d4af37";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Member photo, overlapping the bottom of the portrait
    var cx = LX + LW / 2, cy = LY + LH + 6, r = 66;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
    ctx.fillStyle = "#d4af37";
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "#13305a";
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    if (data.photoBlob) {
      var photoUrl = URL.createObjectURL(data.photoBlob);
      var pimg = await loadImage(photoUrl);
      if (pimg) drawCover(ctx, pimg, cx - r, cy - r, r * 2, r * 2, 0.5);
      URL.revokeObjectURL(photoUrl);
    }
    ctx.restore();

    // Member ID under the photo
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.font = "600 12px " + BODY;
    ctx.fillText("MEMBER ID", cx, 556);
    ctx.fillStyle = "#f1dc9a";
    ctx.font = "700 20px " + HEAD;
    ctx.fillText(data.memberId, cx, 584);

    // Right panel: header
    var RX = 410, RW = 556;
    ctx.textAlign = "left";
    ctx.fillStyle = "#f1dc9a";
    ctx.font = "700 24px " + HEAD;
    ctx.fillText("SRI RATAN TATA SEVA SAMITHI", RX, 96);
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.font = "600 14px " + BODY;
    ctx.fillText("MEMBERSHIP IDENTITY CARD", RX, 122);

    ctx.strokeStyle = "rgba(212,175,55,0.55)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(RX, 142);
    ctx.lineTo(RX + RW, 142);
    ctx.stroke();

    // Name
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.font = "600 13px " + BODY;
    ctx.textAlign = "left";
    ctx.fillText("MEMBER NAME", RX, 186);
    ctx.fillStyle = "#ffffff";
    fitText(ctx, data.name, RW, "700", 40, HEAD);
    ctx.fillText(data.name, RX, 228);

    // Details
    var maskedMobile = "+91 XXXXXX" + data.mobile.slice(-4);
    drawField(ctx, "DATE OF BIRTH", data.dob, RX, 290, "600 24px " + HEAD);
    drawField(ctx, "MOBILE", maskedMobile, RX + 270, 290, "600 24px " + HEAD);
    drawField(ctx, "MEMBER SINCE", todayDisplay(), RX, 378, "600 24px " + HEAD);
    drawField(ctx, "MEMBERSHIP", "Active", RX + 270, 378, "600 24px " + HEAD);

    // Footer
    ctx.strokeStyle = "rgba(212,175,55,0.55)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(RX, 470);
    ctx.lineTo(RX + RW, 470);
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.font = "500 14px " + BODY;
    ctx.fillText("Membership of Sri Ratan Tata Seva Samithi", RX, 500);

    ctx.fillStyle = "#f1dc9a";
    ctx.font = "600 13px " + BODY;
    ctx.fillText("sriratantatasevasamithi.org", RX, 548);

    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.font = "500 12px " + BODY;
    ctx.fillText("Designed by NTS Technologies, Tirupati", RX + RW, 548);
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

      // 2) Save the member details (with generated membership ID)
      var memberId = makeMemberId();
      var ins = await client.from("registrations").insert({
        id: id,
        member_id: memberId,
        full_name: fullName.value.trim(),
        date_of_birth: dob,
        mobile: mobile.value.trim(),
        photo_path: photoPath,
        consent: true,
        status: "pending",
        source: "website"
      });
      if (ins.error) throw ins.error;

      // 3) Keep card details before the form is cleared
      var cardData = {
        name: fullName.value.trim(),
        dob: pad(parseInt(dobDay.value, 10)) + "-" + pad(parseInt(dobMonth.value, 10)) + "-" + dobYear.value,
        mobile: mobile.value.trim(),
        memberId: memberId,
        photoBlob: photoBlob
      };

      // 4) Success message, reset the form, show the ID card
      form.reset();
      clearPhoto();
      stopCamera();
      showMsg("Welcome to Sri Ratan Tata Seva Samithi! Your membership ID card is ready below.", "success");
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
})();
