# Womo Dashboard

Eine schlanke Website, die dein Home Assistant im Wohnmobil **live** anzeigt: Akku, Wasser, Gas, Heizung, Türen, Netz.
Ein paar Dinge lassen sich auch schalten: Außenlicht, Heizung, Thermostat, Wunschtemperatur, Ladegerät.

Reines HTML/CSS/JavaScript, kein Build-Schritt. Die Seite verbindet sich direkt im Browser über die
WebSocket-API mit Home Assistant.

| Datei | Inhalt |
|---|---|
| `index.html` | Seitengerüst |
| `config.js` | **Welche Entitäten wo angezeigt werden**. Hier passt du Kacheln an |
| `app.js` | Verbindung zu HA und Darstellung |
| `style.css` | Aussehen (hell/dunkel automatisch) |
| `demo.js` | Beispielwerte für den Demo-Modus |

## Ausprobieren

`index.html` im Browser öffnen. Ohne gespeicherte Verbindung startet ein **Demo-Modus** mit Beispielwerten.
Über ⚙ oben rechts trägst du Adresse und Token ein.

## Mit Home Assistant verbinden

1. **Token erstellen:** In Home Assistant unten links auf dein Profil → Reiter *Sicherheit* →
   *Langlebige Zugangstoken* → *Token erstellen*. Den Token kopieren.
2. Auf der Website ⚙ öffnen, die **Adresse** deines HA eintragen (z. B. `https://xxxx.ui.nabu.casa`
   oder deine Tailscale-Adresse) und den **Token** einfügen → *Verbinden*.

Der Token wird nur im `localStorage` deines Browsers gespeichert, nie im Repository.
Wer den Token hat, kann dein HA steuern. Deshalb: nicht weitergeben und bei Verlust in HA löschen.

## Wo die Seite liegen kann

### Variante A: direkt aus Home Assistant (am einfachsten)
Alle Dateien nach `/config/www/womo/` in HA kopieren (z. B. mit dem Add-on *File Editor* oder *Samba*).
Aufruf dann unter `https://<deine-ha-adresse>/local/womo/index.html`. Die Adresse wird automatisch vorbelegt,
und es ist keine weitere Konfiguration nötig.

### Variante B: GitHub Pages
1. Im Repo auf GitHub: *Settings → Pages → Branch* auswählen und speichern.
2. Weil die Seite dann von `https://eschket.github.io` kommt, muss HA diese Herkunft erlauben.
   In `configuration.yaml` ergänzen und HA neu starten:
   ```yaml
   http:
     cors_allowed_origins:
       - https://eschket.github.io
   ```
3. Die HA-Adresse muss **https** sein (Nabu Casa oder Tailscale mit HTTPS), sonst blockiert der Browser die
   Verbindung von einer https-Seite aus.

Hinweis: Wenn das Repo öffentlich ist, ist auch die Seite öffentlich. Ohne deinen Token sieht man aber nur
den Demo-Modus.

## Kacheln anpassen

In `config.js` hat jeder Bereich eine Liste `tiles`. Beispiel:

```js
{ type: "value",  entity: "sensor.womo_innenraum_temperatur", label: "Innen", decimals: 1 },
{ type: "toggle", entity: "light.womo_aussenbeleuchtung",     label: "Außenlicht" },
```

Verfügbare Typen sind oben in `config.js` beschrieben (`value`, `gauge`, `binary`, `toggle`, `script`,
`number`, `level`, `weather`). Mit `confirm: true` fragt die Seite vor dem Schalten nach.

Hinweise, die Skripte in `input_text.womo_hinweistext` schreiben (z. B. „Heizung gesperrt …“),
erscheinen automatisch als Einblendung unten.
