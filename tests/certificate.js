async function testCertificates() {
  if (location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
    throw new Error("Urkundentests nur auf einer lokalen Ergebnisseite ausführen.");
  }
  if (document.body.dataset.page !== "ergebnisse" || !window.PDFLib) {
    throw new Error("Lokale Ergebnisseite mit geladener PDF-Bibliothek öffnen.");
  }

  var ages = ["Minis", "U8", "U10", "U12", "U14", "U16", "U18", "Erwachsene", "Unbekannt"];
  var circleY = [479, 502, 525, 549, 573, 573, 596, 596];
  var originalFetch = window.fetch;
  var originalCreate = URL.createObjectURL;
  var originalRevoke = URL.revokeObjectURL;
  var originalClick = HTMLAnchorElement.prototype.click;
  var prototype = PDFLib.PDFPage.prototype;
  var originalText = prototype.drawText;
  var originalLine = prototype.drawLine;
  var root = document.getElementById("data");
  var testRoot = root.cloneNode(false);
  root.replaceWith(testRoot);
  var drawn = [];
  var completed = 0;
  var script;
  try {
    window.fetch = function (url, options) {
      if (String(url).indexOf("action=getErgebnisse") !== -1) {
        return Promise.resolve(new Response(JSON.stringify({
          Minis: { categories: [{ ageGroup: "Minis", gender: "Weiblich", results: [{
            Name: "Test Erstes Rennen", Platz: "2", Zeit: "00:12:34"
          }] }] },
          Damen: { categories: ages.map(function (age) {
            return { ageGroup: age, gender: "Weiblich", results: [{
              Name: (age === "U18" ? "Łucja " : "Test ") + age, Platz: "2", Zeit: "00:12:34"
            }] };
          }) }
        }), { status: 200, headers: { "Content-Type": "application/json" } }));
      }
      return originalFetch.call(this, url, options);
    };
    prototype.drawText = function (text, options) {
      drawn.push({ text: text });
      return originalText.call(this, text, options);
    };
    prototype.drawLine = function (options) {
      drawn.push({ line: options });
      return originalLine.call(this, options);
    };
    URL.createObjectURL = function () { completed++; return "blob:test"; };
    URL.revokeObjectURL = function () {};
    HTMLAnchorElement.prototype.click = function () {};
    script = document.createElement("script");
    script.src = "../assets/site.js";
    await new Promise(function (resolve, reject) {
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });

    async function waitFor(condition) {
      for (var i = 0; i < 100; i++) {
        if (condition()) return;
        await new Promise(function (resolve) { setTimeout(resolve, 50); });
      }
      throw new Error("Zeitüberschreitung beim Urkundentest.");
    }

    await waitFor(function () { return testRoot.querySelectorAll(".certificate-button").length === ages.length + 1; });
    var tabs = testRoot.querySelectorAll('[role="tab"]');
    var panels = testRoot.querySelectorAll('[role="tabpanel"]');
    if (tabs.length !== 2 || tabs[0].textContent !== "Minis" || tabs[1].textContent !== "Damen/U18" ||
        tabs[0].getAttribute("aria-selected") !== "true" || panels[0].hidden || !panels[1].hidden) {
      throw new Error("Die Ergebnisauswahl zeigt nicht das erste verfügbare Rennen.");
    }
    tabs[1].click();
    if (tabs[0].getAttribute("aria-selected") !== "false" || tabs[1].getAttribute("aria-selected") !== "true" ||
        !panels[0].hidden || panels[1].hidden || !panels[1].textContent.includes("Łucja U18")) {
      throw new Error("Das ausgewählte Rennen wird nicht korrekt angezeigt.");
    }
    var buttons = panels[1].querySelectorAll(".certificate-button");
    for (var i = 0; i < circleY.length; i++) {
      drawn = [];
      buttons[i].click();
      await waitFor(function () { return completed === i + 1; });
      var texts = drawn.filter(function (item) { return item.text; }).map(function (item) { return item.text; });
      var lines = drawn.filter(function (item) { return item.line; });
      if (texts.indexOf((ages[i] === "U18" ? "Łucja " : "Test ") + ages[i]) === -1 ||
          texts.indexOf(i === 0 ? "00:00:00" : "00:12:34") === -1 ||
          texts.indexOf(i === 0 ? "1. Platz" : "2. Platz") === -1 ||
          lines.length !== 2 || Math.abs(lines[0].line.start.y - (842 - circleY[i])) > 2) {
        throw new Error("Falsche Urkunde für " + ages[i] + ".");
      }
    }
    buttons[8].click();
    await waitFor(function () { return !document.getElementById("certificate-status").hidden; });
    if (completed !== 8 || !document.getElementById("certificate-status").textContent.includes("keine Strecke")) {
      throw new Error("Unbekannte Altersklassen müssen einen Fehler statt einer falschen Strecke liefern.");
    }
    tabs[0].click();
    if (panels[0].hidden || !panels[1].hidden) throw new Error("Der Wechsel zurück zum ersten Rennen ist fehlgeschlagen.");
    drawn = [];
    panels[0].querySelector(".certificate-button").click();
    await waitFor(function () { return completed === 9; });
    if (!drawn.some(function (item) { return item.text === "Test Erstes Rennen"; })) {
      throw new Error("Die Urkunde gehört nicht zum ausgewählten Rennen.");
    }
    return "PASS: Rennwechsel und Urkunden für alle Strecken, Minis-Regel und unbekannte Altersklasse.";
  } finally {
    window.fetch = originalFetch;
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    HTMLAnchorElement.prototype.click = originalClick;
    prototype.drawText = originalText;
    prototype.drawLine = originalLine;
    if (script) script.remove();
    testRoot.replaceWith(root);
    document.getElementById("certificate-status").hidden = true;
  }
}
