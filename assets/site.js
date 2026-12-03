(function () {
  "use strict";

  var races = [
    { key: "Minis", label: "Minis" },
    { key: "U8", label: "U8" },
    { key: "U10", label: "U10" },
    { key: "U12", label: "U12" },
    { key: "U14U16", label: "U14 und U16", tab: "U14/U16" },
    { key: "Maenner", label: "U18 männlich und Männer", tab: "Männer/U18" },
    { key: "Damen", label: "U18 weiblich und Damen", tab: "Damen/U18" }
  ];

  function status(message, isError) {
    var root = document.getElementById("data");
    root.className = "status" + (isError ? " error" : "");
    root.textContent = message;
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[char];
    });
  }

  function apiUrl(action) {
    var configured = window.NIKOLAUSLAUF_CONFIG && window.NIKOLAUSLAUF_CONFIG.apiUrl;
    if (!configured) {
      throw new Error("Die Datenanbindung ist noch nicht eingerichtet.");
    }
    return configured + (configured.indexOf("?") === -1 ? "?" : "&") + "action=" + encodeURIComponent(action);
  }

  function fetchData(action) {
    return Promise.resolve().then(function () {
      return fetch(apiUrl(action));
    }).then(function (response) {
      if (!response.ok) throw new Error("Der Datenserver antwortet mit HTTP " + response.status + ".");
      return response.json();
    }).then(function (data) {
      if (!data || data.error) throw new Error(data && data.error ? data.error : "Unerwartetes Datenformat.");
      return data;
    });
  }

  function table(headers, rows, certificates) {
    var html = '<div class="table-wrap"><table><thead><tr>';
    headers.forEach(function (header) { html += "<th>" + escapeHtml(header) + "</th>"; });
    if (certificates) html += "<th>Urkunde</th>";
    html += "</tr></thead><tbody>";
    rows.forEach(function (row, index) {
      html += "<tr>";
      headers.forEach(function (header) { html += "<td>" + escapeHtml(row[header]) + "</td>"; });
      if (certificates) {
        html += '<td><button type="button" class="certificate-button" data-certificate="' +
          certificates[index] + '" aria-label="Urkunde für ' + escapeHtml(row.Name) +
          ' herunterladen">↓ Urkunde PDF</button></td>';
      }
      html += "</tr>";
    });
    return html + "</tbody></table></div>";
  }

  function renderTabs(items) {
    var html = '<div class="tabs" role="tablist" aria-label="Rennen">';
    items.forEach(function (item, index) {
      html += '<button type="button" role="tab" id="tab-' + item.id + '" aria-controls="panel-' + item.id +
        '" aria-selected="' + (index === 0 ? "true" : "false") + '">' + escapeHtml(item.label) + "</button>";
    });
    return html + "</div>";
  }

  function bindTabs(root) {
    root.querySelectorAll('[role="tab"]').forEach(function (tab) {
      tab.addEventListener("click", function () {
        root.querySelectorAll('[role="tab"]').forEach(function (item) {
          item.setAttribute("aria-selected", item === tab ? "true" : "false");
        });
        root.querySelectorAll('[role="tabpanel"]').forEach(function (panel) {
          panel.hidden = panel.id !== tab.getAttribute("aria-controls");
        });
      });
    });
  }

  function renderParticipants(data) {
    var root = document.getElementById("data");
    var maxParticipants = 80;
    var html = renderTabs(races.map(function (race) {
      return { id: race.key, label: (race.tab || race.label) + " (" + (data[race.key] || []).length + ")" };
    }));

    races.forEach(function (race, raceIndex) {
      var participants = data[race.key] || [];
      var filledPlaces = Math.min(participants.length, maxParticipants);
      var percent = filledPlaces / maxParticipants * 100;
      html += '<section class="race" role="tabpanel" id="panel-' + race.key + '" aria-labelledby="tab-' +
        race.key + '"' + (raceIndex === 0 ? "" : " hidden") + '><div class="race-header"><h2>' +
        escapeHtml(race.label) + '</h2><span class="race-count">' + participants.length + " / " +
        maxParticipants + ' Teilnehmer</span><div class="capacity-bar" role="progressbar" aria-label="Belegte Startplätze" aria-valuemin="0" aria-valuemax="' +
        maxParticipants + '" aria-valuenow="' + filledPlaces + '" aria-valuetext="' + participants.length +
        ' von ' + maxParticipants + ' Startplätzen belegt"><div class="capacity-fill" style="width:' +
        percent + '%"></div></div></div>';
      if (!participants.length) {
        html += '<p class="empty">Noch keine veröffentlichten Anmeldungen.</p>';
      } else {
        ["Minis", "U8", "U10", "U12", "U14", "U16", "U18", "Erwachsene", "Unbekannt"].forEach(function (ageGroup) {
          ["Weiblich", "Männlich", "Unbekannt"].forEach(function (gender) {
            var group = participants.filter(function (person) {
              return (person.altersklasse || "Unbekannt") === ageGroup &&
                (person.geschlecht || "Unbekannt") === gender;
            });
            if (!group.length) return;
            html += '<h3 class="subheading">' + escapeHtml(ageGroup + " – " + gender) +
              " (" + group.length + ")</h3>";
            html += table(["#", "Name", "Verein/Team"], group.map(function (person, index) {
              return { "#": index + 1, "Name": person.name, "Verein/Team": person.team };
            }));
          });
        });
      }
      html += "</section>";
    });
    root.className = "";
    root.innerHTML = html;
    bindTabs(root);
  }

  function renderResults(data) {
    var root = document.getElementById("data");
    var certificates = [];
    var raceIds = Object.keys(data).sort(function (a, b) {
      return races.findIndex(function (race) { return race.key === a; }) -
        races.findIndex(function (race) { return race.key === b; });
    });
    if (!raceIds.length) {
      status("Noch keine Ergebnisse veröffentlicht.", false);
      return;
    }

    var html = renderTabs(raceIds.map(function (id, index) {
      var race = races.find(function (item) { return item.key === id; });
      return { id: "result-" + index, label: race ? (race.tab || race.label) : "Rennen " + id };
    }));
    raceIds.forEach(function (id, index) {
      var race = data[id] || {};
      var label = races.find(function (item) { return item.key === id; });
      html += '<section class="race" role="tabpanel" id="panel-result-' + index +
        '" aria-labelledby="tab-result-' + index + '"' + (index === 0 ? "" : " hidden") +
        '><h2>' + escapeHtml(label ? label.label : "Rennen " + id) + "</h2>";
      (race.categories || []).forEach(function (category) {
        var ageGroup = String(category.ageGroup || "").replace(/^AK_/, "");
        var title = [ageGroup, category.gender].filter(Boolean).join(" – ");
        html += '<h3 class="subheading">' + escapeHtml(title) + "</h3>";
        var rows = category.results || [];
        if (rows.length) {
          var certificateIds = rows.map(function (row) {
            return certificates.push({ race: id, ageGroup: ageGroup, name: row.Name,
              place: row.Platz, time: row.Zeit }) - 1;
          });
          html += table(["Platz", "Name", "Verein/Team", "Zeit", "Stadtmeister-Platz"], rows.map(function (row) {
            return {
              "Platz": row["Platz"],
              "Name": row["Name"],
              "Verein/Team": row["Verein/Team"],
              "Zeit": row["Zeit"],
              "Stadtmeister-Platz": row["Stadtmeister-Platz"] || "–"
            };
          }), certificateIds);
        } else {
          html += '<p class="empty">Noch keine Ergebnisse in dieser Wertung.</p>';
        }
      });
      if (!(race.categories || []).length) {
        html += '<p class="empty">Noch keine Ergebnisse veröffentlicht.</p>';
      }
      html += "</section>";
    });
    root.className = "";
    root.innerHTML = html;
    bindTabs(root);
    root.addEventListener("click", function (event) {
      var button = event.target.closest(".certificate-button");
      if (!button || !root.contains(button)) return;
      var certificate = certificates[Number(button.dataset.certificate)];
      if (!certificate) return;
      downloadCertificate(certificate, button);
    });
  }

  async function downloadCertificate(certificate, button) {
    var message = document.getElementById("certificate-status");
    message.hidden = true;
    button.disabled = true;
    try {
      var distances = { Minis: 0, U8: 1, U10: 2, U12: 3, U14: 4, U16: 4, U18: 5, Erwachsene: 5 };
      if (!Object.prototype.hasOwnProperty.call(distances, certificate.ageGroup)) {
        throw new Error("Für diese Altersklasse ist keine Strecke hinterlegt.");
      }
      var distance = distances[certificate.ageGroup];
      if (!certificate.name || !certificate.place || !certificate.time) {
        throw new Error("Name, Platz oder Zeit fehlen im Ergebnis.");
      }
      if (!window.PDFLib || !window.fontkit) throw new Error("Die PDF-Bibliothek konnte nicht geladen werden.");
      var response = await fetch("./Urkunde.pdf");
      if (!response.ok) throw new Error("Die Urkundenvorlage konnte nicht geladen werden (HTTP " + response.status + ").");
      var pdf = await window.PDFLib.PDFDocument.load(await response.arrayBuffer());
      if (pdf.getPageCount() !== 1) throw new Error("Die Urkundenvorlage muss genau eine Seite enthalten.");
      var page = pdf.getPage(0);
      var fontResponse = await fetch("https://cdn.jsdelivr.net/gh/notofonts/noto-fonts@ffebf8c1ee449e544955a7e813c54f9b73848eac/hinted/ttf/NotoSans/NotoSans-Bold.ttf");
      if (!fontResponse.ok) throw new Error("Die Urkundenschrift konnte nicht geladen werden (HTTP " + fontResponse.status + ").");
      pdf.registerFontkit(window.fontkit);
      var font = await pdf.embedFont(await fontResponse.arrayBuffer(), { subset: true });
      var width = page.getWidth();
      var height = page.getHeight();
      var sx = width / 595;
      var sy = height / 842;
      function centered(text, x, y, maxWidth, initialSize) {
        text = text.normalize("NFC");
        try {
          if (Array.from(text).some(function (character) { return !font.getCharacterSet().includes(character.codePointAt(0)); })) {
            throw new Error("Fehlendes Zeichen");
          }
        } catch (error) {
          throw new Error("Der Name oder ein Ergebnis enthält Zeichen, die die Urkundenschrift nicht unterstützt.");
        }
        var size = initialSize;
        while (size > 8 && font.widthOfTextAtSize(text, size) > maxWidth) size -= 0.5;
        if (font.widthOfTextAtSize(text, size) > maxWidth) {
          throw new Error("Der Name oder ein Ergebnis ist für die Urkunde zu lang.");
        }
        page.drawText(text, { x: x * sx - font.widthOfTextAtSize(text, size) / 2,
          y: (842 - y) * sy, size: size, font: font, color: window.PDFLib.rgb(0, 0, 0) });
      }
      centered(String(certificate.name), 307, 432, 250 * sx, 18 * sx);
      centered(certificate.race === "Minis" || certificate.ageGroup === "Minis" ? "00:00:00" : String(certificate.time),
        371, 511, 120 * sx, 14 * sx);
      centered((certificate.race === "Minis" || certificate.ageGroup === "Minis" ? "1" : String(certificate.place)) + ". Platz",
        371, 575, 120 * sx, 14 * sx);
      var circleY = [479, 502, 525, 549, 573, 596][distance];
      page.drawLine({ start: { x: 168 * sx, y: (842 - circleY) * sy },
        end: { x: 171 * sx, y: (842 - circleY - 4) * sy }, thickness: 1.8 * sx });
      page.drawLine({ start: { x: 171 * sx, y: (842 - circleY - 4) * sy },
        end: { x: 177 * sx, y: (842 - circleY + 4) * sy }, thickness: 1.8 * sx });
      var bytes = await pdf.save();
      var url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      var link = document.createElement("a");
      link.href = url;
      link.download = "Urkunde_" + String(certificate.name).trim().replace(/[^\p{L}\p{N}-]+/gu, "_") + "_Nikolauslauf_2026.pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    } catch (error) {
      console.error("Urkunde konnte nicht erstellt werden:", error);
      message.textContent = "Urkunde konnte nicht erstellt werden: " + (error.message || String(error));
      message.hidden = false;
    } finally {
      button.disabled = false;
    }
  }

  var page = document.body.getAttribute("data-page");
  if (!page) return;

  fetchData(page === "teilnehmer" ? "getTeilnehmer" : "getErgebnisse")
    .then(page === "teilnehmer" ? renderParticipants : renderResults)
    .catch(function (error) {
      status(error.message || "Die Daten konnten nicht geladen werden.", true);
    });
})();
