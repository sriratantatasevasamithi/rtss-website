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

      // 2) Save the member details
      var ins = await client.from("registrations").insert({
        id: id,
        full_name: fullName.value.trim(),
        date_of_birth: dob,
        mobile: mobile.value.trim(),
        photo_path: photoPath,
        consent: true,
        status: "pending",
        source: "website"
      });
      if (ins.error) throw ins.error;

      // 3) Success
      form.reset();
      clearPhoto();
      stopCamera();
      showMsg("Thank you! Your registration is received. Membership will be confirmed after verification.", "success");
    } catch (err) {
      showMsg(friendlyError(err), "error");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Submit Registration";
    }
  });
})();
