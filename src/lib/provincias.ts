export const PROVINCIAS = [
  "A Coruña", "Álava", "Albacete", "Alicante", "Almería", "Asturias", "Ávila", "Badajoz", "Barcelona",
  "Burgos", "Cáceres", "Cádiz", "Cantabria", "Castellón", "Ceuta", "Ciudad Real", "Córdoba", "Cuenca",
  "Girona", "Granada", "Guadalajara", "Gipuzkoa", "Huelva", "Huesca", "Illes Balears", "Jaén", "La Rioja",
  "Las Palmas", "León", "Lleida", "Lugo", "Madrid", "Málaga", "Melilla", "Murcia", "Navarra", "Ourense",
  "Palencia", "Pontevedra", "Salamanca", "Santa Cruz de Tenerife", "Segovia", "Sevilla", "Soria",
  "Tarragona", "Teruel", "Toledo", "Valencia", "Valladolid", "Bizkaia", "Zamora", "Zaragoza",
] as const;

export const LINKS = {
  play: "https://play.google.com/store/apps/details?id=com.hyliaapps.breiko",
  appStore: "https://apps.apple.com/es/app/breiko-breiko/id1545359744",
  matriz: "https://breikobreiko.com",
  privacidad: "https://breikobreiko.com/politica-privacidad",
  cookies: "https://breikobreiko.com/politica-cookies",
  email: "canal19@breikobreiko.com",
};

/** Código INE de cada provincia (el que usan el WS y las bolsas). */
export const PROVINCIAS_INE: ReadonlyArray<readonly [number, string]> = [
  [1, "Álava"], [2, "Albacete"], [3, "Alicante"], [4, "Almería"], [5, "Ávila"], [6, "Badajoz"], [7, "Illes Balears"],
  [8, "Barcelona"], [9, "Burgos"], [10, "Cáceres"], [11, "Cádiz"], [12, "Castellón"], [13, "Ciudad Real"], [14, "Córdoba"],
  [15, "A Coruña"], [16, "Cuenca"], [17, "Girona"], [18, "Granada"], [19, "Guadalajara"], [20, "Gipuzkoa"], [21, "Huelva"],
  [22, "Huesca"], [23, "Jaén"], [24, "León"], [25, "Lleida"], [26, "La Rioja"], [27, "Lugo"], [28, "Madrid"], [29, "Málaga"],
  [30, "Murcia"], [31, "Navarra"], [32, "Ourense"], [33, "Asturias"], [34, "Palencia"], [35, "Las Palmas"], [36, "Pontevedra"],
  [37, "Salamanca"], [38, "Santa Cruz de Tenerife"], [39, "Cantabria"], [40, "Segovia"], [41, "Sevilla"], [42, "Soria"],
  [43, "Tarragona"], [44, "Teruel"], [45, "Toledo"], [46, "Valencia"], [47, "Valladolid"], [48, "Bizkaia"], [49, "Zamora"],
  [50, "Zaragoza"], [51, "Ceuta"], [52, "Melilla"],
];
export const nombreProvincia = (codigo: unknown) => PROVINCIAS_INE.find(([c]) => c === Number(codigo))?.[1];
