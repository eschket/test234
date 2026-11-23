// Welche Home-Assistant-Entitäten wo angezeigt werden.
// Hier kannst du Kacheln hinzufügen, entfernen oder umbenennen.
//
// Kachel-Typen:
//   value   – Zahl/Text mit Einheit           { entity, label, decimals?, unit? }
//   gauge   – Füllstandsbalken 0–100 %         { entity, label, warnBelow? }
//   binary  – Ein/Aus-Zustand                  { entity, label, on, off, alertOn? }
//   toggle  – Schalter (light/switch/input_boolean) { entity, label, confirm? }
//   script  – Knopf, der ein Skript startet    { entity, label, stateEntity?, confirm? }
//   number  – Wert mit +/- (input_number)      { entity, label }
//   level   – Wasserwaage (Libelle)            { x, y, x0, y0, label }
//   weather – Wetterkachel                     { entity, label }

window.DASHBOARD = {
  title: "Womo",
  sections: [
    {
      id: "energie",
      title: "Energie",
      tiles: [
        { type: "gauge", entity: "sensor.c3_7d_78_ef_3b_45_batterie", label: "Akku (SmartShunt)", warnBelow: 25, big: true },
        { type: "value", entity: "sensor.c3_7d_78_ef_3b_45_spannung", label: "Spannung", decimals: 2 },
        { type: "value", entity: "sensor.c3_7d_78_ef_3b_45_stromstarke", label: "Strom", decimals: 2 },
        { type: "value", entity: "sensor.c0_d6_3c_5d_7d_ce_leistung", label: "Leistung (BMS)", decimals: 1 },
        { type: "value", entity: "sensor.womo_akku_restlaufzeit_berechnet", label: "Restlaufzeit", decimals: 0 },
        { type: "value", entity: "sensor.c0_d6_3c_5d_7d_ce_temperatur", label: "Akku-Temperatur", decimals: 1 },
        { type: "value", entity: "sensor.womo_landstrom_ladeleistung", label: "Landstrom laden", decimals: 0 },
        { type: "value", entity: "sensor.womo_ladebooster_leistung", label: "Ladebooster", decimals: 0 },
        { type: "value", entity: "sensor.womo_d2_86_84_d0_a8_53_eingangsspannung", label: "Starterbatterie", decimals: 2 },
        { type: "value", entity: "sensor.womo_akku_verbraucht_heute", label: "Verbraucht heute", decimals: 2 },
        { type: "value", entity: "sensor.womo_akku_geladen_heute", label: "Geladen heute", decimals: 2 },
        { type: "binary", entity: "binary_sensor.c0_d6_3c_5d_7d_ce_problem", label: "BMS", on: "Problem", off: "OK", alertOn: true },
        { type: "toggle", entity: "switch.womo_landstromladegerat", label: "Landstromladegerät", confirm: true },
        { type: "toggle", entity: "input_boolean.womo_akku_vollladen", label: "Akku vollladen" },
      ],
    },
    {
      id: "wasser",
      title: "Wasser & Gas",
      tiles: [
        { type: "gauge", entity: "sensor.womo_womo_wassertank_frischwasser_fullstand", label: "Frischwasser", warnBelow: 15, big: true },
        { type: "value", entity: "input_number.womo_abwasser_liter", label: "Abwasser", decimals: 1 },
        { type: "value", entity: "sensor.pro_check_e559_tank_level", label: "Gasflasche (Füllhöhe)", decimals: 1 },
        { type: "value", entity: "sensor.womo_pro_check_e559_womo_gas_fullstand_anderung_pro_tag", label: "Gas pro Tag", decimals: 2 },
        { type: "level", x: "sensor.pro_check_e559_position_x", y: "sensor.pro_check_e559_position_y",
          x0: "input_number.womo_libelle_nullpunkt_x", y0: "input_number.womo_libelle_nullpunkt_y", label: "Libelle" },
        { type: "script", entity: "script.womo_libelle_nullpunkt_setzen", label: "Libelle nullen", confirm: true },
      ],
    },
    {
      id: "klima",
      title: "Klima & Heizung",
      tiles: [
        { type: "value", entity: "sensor.womo_innenraum_temperatur", label: "Innen", decimals: 1, big: true },
        { type: "value", entity: "sensor.womo_innenraum_luftfeuchtigkeit", label: "Luftfeuchte innen", decimals: 0 },
        { type: "value", entity: "sensor.signify_netherlands_b_v_sml004_temperatur", label: "Außen", decimals: 1 },
        { type: "value", entity: "sensor.womo_batteriefach_temperatur", label: "Ausströmer", decimals: 1 },
        { type: "weather", entity: "weather.forecast_home", label: "Wetter" },
        { type: "value", entity: "sensor.womo_heizung_betrieb", label: "Heizung" },
        { type: "script", entity: "script.womo_heizung_schalten", stateEntity: "light.ambiente_bett_leuchte",
          label: "Heizung an/aus", confirm: true },
        { type: "value", entity: "timer.heizung_sperre", label: "Heizungssperre" },
        { type: "toggle", entity: "input_boolean.womo_thermostat_aktiv", label: "Thermostat" },
        { type: "number", entity: "input_number.womo_wunschtemperatur", label: "Wunschtemperatur" },
        { type: "toggle", entity: "input_boolean.heizplan_aktiv", label: "Heizplan" },
        { type: "value", entity: "sensor.heizung_laufzeit_heute", label: "Laufzeit heute", decimals: 1 },
        { type: "value", entity: "sensor.heizung_laufzeit_7_tage", label: "Laufzeit 7 Tage", decimals: 1 },
      ],
    },
    {
      id: "sicherheit",
      title: "Sicherheit & Netz",
      tiles: [
        { type: "binary", entity: "binary_sensor.schiebetur", label: "Schiebetür", on: "Offen", off: "Zu", alertOn: true },
        { type: "binary", entity: "binary_sensor.dachluke", label: "Dachluke", on: "Offen", off: "Zu", alertOn: true },
        { type: "binary", entity: "binary_sensor.signify_netherlands_b_v_sml004", label: "Bewegung außen", on: "Bewegung", off: "Ruhig" },
        { type: "toggle", entity: "light.womo_aussenbeleuchtung", label: "Außenlicht" },
        { type: "toggle", entity: "input_boolean.womo_aussenlicht_automatik", label: "Außenlicht-Automatik" },
        { type: "binary", entity: "binary_sensor.womo_gl_inet_x2000_repeater_connected", label: "WLAN-Repeater", on: "Verbunden", off: "Getrennt" },
        { type: "value", entity: "sensor.womo_gl_inet_x2000_repeater_signal", label: "WLAN-Signal" },
        { type: "value", entity: "sensor.womo_gl_inet_x2000_cellular_signal", label: "Mobilfunk-Signal" },
        { type: "value", entity: "sensor.womo_sim_daten_heute", label: "SIM-Daten heute", decimals: 2 },
        { type: "value", entity: "sensor.womo_gl_inet_x2000_connected_clients", label: "Geräte im WLAN" },
      ],
    },
  ],
};
