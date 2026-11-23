// Beispielwerte für den Demo-Modus (ohne Verbindung zu Home Assistant).
// Keine echten Standort- oder Netzwerkdaten.
window.DEMO_STATES = (() => {
  const u = (state, unit, extra = {}) => ({ state: String(state), attributes: { unit_of_measurement: unit, ...extra } });
  const b = (state) => ({ state, attributes: {} });
  return {
    "sensor.c3_7d_78_ef_3b_45_batterie": u(69.5, "%"),
    "sensor.c3_7d_78_ef_3b_45_spannung": u(13.22, "V"),
    "sensor.c3_7d_78_ef_3b_45_stromstarke": u(-0.73, "A"),
    "sensor.c0_d6_3c_5d_7d_ce_leistung": u(-9.3, "W"),
    "sensor.womo_akku_restlaufzeit_berechnet": u(291.8, "h"),
    "sensor.c0_d6_3c_5d_7d_ce_temperatur": u(3.3, "°C"),
    "sensor.womo_landstrom_ladeleistung": u(0, "W"),
    "sensor.womo_ladebooster_leistung": u(0, "W"),
    "sensor.womo_d2_86_84_d0_a8_53_eingangsspannung": u(12.94, "V"),
    "sensor.womo_akku_verbraucht_heute": u(0.16, "kWh"),
    "sensor.womo_akku_geladen_heute": u(0, "kWh"),
    "binary_sensor.c0_d6_3c_5d_7d_ce_problem": b("off"),
    "switch.womo_landstromladegerat": b("off"),
    "input_boolean.womo_akku_vollladen": b("off"),

    "sensor.womo_womo_wassertank_frischwasser_fullstand": u(62, "%"),
    "input_number.womo_abwasser_liter": u(9, "l", { min: 0, max: 1000, step: 0.1 }),
    "sensor.pro_check_e559_tank_level": u(17.7, "cm"),
    "sensor.womo_pro_check_e559_womo_gas_fullstand_anderung_pro_tag": u(-0.13, "cm"),
    "sensor.pro_check_e559_position_x": u(217, ""),
    "sensor.pro_check_e559_position_y": u(220, ""),
    "input_number.womo_libelle_nullpunkt_x": u(215, ""),
    "input_number.womo_libelle_nullpunkt_y": u(218, ""),
    "script.womo_libelle_nullpunkt_setzen": b("off"),

    "sensor.womo_innenraum_temperatur": u(4.8, "°C"),
    "sensor.womo_innenraum_luftfeuchtigkeit": u(55, "%"),
    "sensor.signify_netherlands_b_v_sml004_temperatur": u(2.3, "°C"),
    "sensor.womo_batteriefach_temperatur": u(2.6, "°C"),
    "weather.forecast_home": { state: "partlycloudy", attributes: { temperature: 1.2, temperature_unit: "°C", humidity: 77, wind_speed: 10.8, wind_speed_unit: "km/h" } },
    "sensor.womo_heizung_betrieb": b("Aus"),
    "script.womo_heizung_schalten": b("off"),
    "light.ambiente_bett_leuchte": b("off"),
    "timer.heizung_sperre": b("idle"),
    "input_boolean.womo_thermostat_aktiv": b("off"),
    "input_number.womo_wunschtemperatur": u(18.5, "°C", { min: 10, max: 26, step: 0.5 }),
    "input_boolean.heizplan_aktiv": b("off"),
    "sensor.heizung_laufzeit_heute": u(0, "h"),
    "sensor.heizung_laufzeit_7_tage": u(17.4, "h"),

    "binary_sensor.schiebetur": b("off"),
    "binary_sensor.dachluke": b("off"),
    "binary_sensor.signify_netherlands_b_v_sml004": b("off"),
    "light.womo_aussenbeleuchtung": b("off"),
    "input_boolean.womo_aussenlicht_automatik": b("on"),
    "binary_sensor.womo_gl_inet_x2000_repeater_connected": b("on"),
    "sensor.womo_gl_inet_x2000_repeater_signal": u(-82, "dBm"),
    "sensor.womo_gl_inet_x2000_cellular_signal": u(-78, "dBm"),
    "sensor.womo_sim_daten_heute": u(0.03, "GB"),
    "sensor.womo_gl_inet_x2000_connected_clients": u(2, ""),
  };
})();
