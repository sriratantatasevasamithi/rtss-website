(function () {
  "use strict";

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

  // ---------- Elements ----------
  var form = document.getElementById("sampleForm");
  var nameInput = document.getElementById("name");
  var dobInput = document.getElementById("dob");
  var mobileInput = document.getElementById("mobile");
  var galleryInput = document.getElementById("galleryInput");
  var cameraBtn = document.getElementById("cameraBtn");
  var cameraWrap = document.getElementById("cameraWrap");
  var video = document.getElementById("video");
  var captureBtn = document.getElementById("captureBtn");
  var captureCanvas = document.getElementById("captureCanvas");
  var photoPreview = document.getElementById("photoPreview");
  var idCanvas = document.getElementById("idCanvas");
  var downloadBtn = document.getElementById("downloadBtn");
  var formMsg = document.getElementById("formMsg");

  var photoDataUrl = null;
  var stream = null;

  function setMsg(text) { formMsg.textContent = text; }

  function stopCamera() {
    if (stream) {
      stream.getTracks().forEach(function (t) { t.stop(); });
      stream = null;
    }
    cameraWrap.hidden = true;
  }

  function setPhoto(dataUrl) {
    photoDataUrl = dataUrl;
    photoPreview.src = dataUrl;
    photoPreview.hidden = false;
  }

  // ---------- Photo: gallery ----------
  galleryInput.addEventListener("change", function (e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (ev) {
      setPhoto(ev.target.result);
      setMsg("Photo selected from gallery.");
    };
    reader.readAsDataURL(file);
  });

  // ---------- Photo: camera ----------
  cameraBtn.addEventListener("click", function () {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMsg("Camera is not supported on this browser. Please choose from gallery.");
      return;
    }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false })
      .then(function (s) {
        stream = s;
        video.srcObject = s;
        cameraWrap.hidden = false;
        setMsg("Camera started. Click Capture Photo.");
      })
      .catch(function () {
        setMsg("Camera permission was denied. Please choose from gallery.");
      });
  });

  captureBtn.addEventListener("click", function () {
    if (!stream) return;
    var w = video.videoWidth || 640;
    var h = video.videoHeight || 480;
    var size = Math.min(w, h);
    captureCanvas.width = 400;
    captureCanvas.height = 400;
    var ctx = captureCanvas.getContext("2d");
    var sx = (w - size) / 2;
    var sy = (h - size) / 2;
    ctx.drawImage(video, sx, sy, size, size, 0, 0, 400, 400);
    setPhoto(captureCanvas.toDataURL("image/jpeg", 0.9));
    stopCamera();
    setMsg("Photo captured.");
  });

  // ---------- ID card drawing ----------
  function maskMobile(num) {
    var digits = (num || "").replace(/\D/g, "");
    if (digits.length !== 10) return "98XXXXXX10";
    return digits.slice(0, 2) + "XXXXXX" + digits.slice(-2);
  }

  function formatDob(value) {
    if (!value) return "01-01-1990";
    var p = value.split("-");
    return p[2] + "-" + p[1] + "-" + p[0];
  }

  function drawIdCard(data) {
    var ctx = idCanvas.getContext("2d");
    var W = idCanvas.width;
    var H = idCanvas.height;

    // Background
    var grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, "#0b1f3a");
    grad.addColorStop(1, "#1d4477");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Gold border
    ctx.strokeStyle = "#c9a227";
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, W - 28, H - 28);

    // Header
    ctx.fillStyle = "#e8d08a";
    ctx.font = "700 26px Georgia, serif";
    ctx.textAlign = "left";
    ctx.fillText("Sri Ratan Tata Seva Samithi", 36, 62);
    ctx.font = "500 14px Arial, sans-serif";
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.fillText("MEMBER ID CARD  |  SAMPLE", 36, 86);

    // Divider
    ctx.strokeStyle = "rgba(201,162,39,0.5)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(36, 104);
    ctx.lineTo(W - 36, 104);
    ctx.stroke();

    // Photo circle
    var px = 120, py = 220, pr = 70;
    ctx.save();
    ctx.beginPath();
    ctx.arc(px, py, pr + 4, 0, Math.PI * 2);
    ctx.fillStyle = "#c9a227";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = "#13305a";
    ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2);

    if (data.photo) {
      var img = new Image();
      img.onload = function () {
        ctx.drawImage(img, px - pr, py - pr, pr * 2, pr * 2);
        ctx.restore();
        drawText();
      };
      img.onerror = function () {
        ctx.restore();
        drawText();
      };
      img.src = data.photo;
    } else {
      ctx.fillStyle = "#e8d08a";
      ctx.font = "700 40px Georgia, serif";
      ctx.textAlign = "center";
      ctx.fillText((data.name || "M").charAt(0).toUpperCase(), px, py + 14);
      ctx.restore();
      drawText();
    }

    function drawText() {
      var x = 230;
      ctx.textAlign = "left";

      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.font = "500 13px Arial, sans-serif";
      ctx.fillText("MEMBER NAME", x, 150);
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 26px Georgia, serif";
      ctx.fillText(data.name || "Sample Member", x, 180);

      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.font = "500 13px Arial, sans-serif";
      ctx.fillText("MEMBER ID", x, 220);
      ctx.fillStyle = "#e8d08a";
      ctx.font = "700 20px Arial, sans-serif";
      ctx.fillText("RTSS-DEMO-0001", x, 245);

      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.font = "500 13px Arial, sans-serif";
      ctx.fillText("DATE OF BIRTH", x, 285);
      ctx.fillStyle = "#ffffff";
      ctx.font = "600 16px Arial, sans-serif";
      ctx.fillText(data.dob, x, 306);

      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.font = "500 13px Arial, sans-serif";
      ctx.fillText("MOBILE", x + 180, 285);
      ctx.fillStyle = "#ffffff";
      ctx.font = "600 16px Arial, sans-serif";
      ctx.fillText(data.mobile, x + 180, 306);

      // Footer
      ctx.strokeStyle = "rgba(201,162,39,0.5)";
      ctx.beginPath();
      ctx.moveTo(36, H - 58);
      ctx.lineTo(W - 36, H - 58);
      ctx.stroke();

      ctx.fillStyle = "rgba(255,255,255,0.7)";
      ctx.font = "500 12px Arial, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("Sample card. Not a valid membership.", 36, H - 34);
      ctx.textAlign = "right";
      ctx.fillText("Designed by NTS Technologies, Tirupati", W - 36, H - 34);

      downloadBtn.disabled = false;
    }
  }

  // ---------- Form submit (sample only, nothing saved) ----------
  form.addEventListener("submit", function (e) {
    e.preventDefault();

    var name = nameInput.value.trim();
    var dob = formatDob(dobInput.value);
    var mobile = maskMobile(mobileInput.value);

    setMsg("Sample ID card generated. Nothing has been saved or submitted.");

    drawIdCard({
      name: name || "Sample Member",
      dob: dob,
      mobile: mobile,
      photo: photoDataUrl
    });
  });

  // ---------- Download sample card ----------
  downloadBtn.addEventListener("click", function () {
    var link = document.createElement("a");
    link.download = "RTSS-sample-id-card.png";
    link.href = idCanvas.toDataURL("image/png");
    document.body.appendChild(link);
    link.click();
    link.remove();
  });

  // Draw an initial empty card on load so the preview is never blank
  drawIdCard({ name: "Sample Member", dob: "01-01-1990", mobile: "98XXXXXX10", photo: null });
  downloadBtn.disabled = false;
})();
