export type RoomSeed = {
  id: string;
  name: string;
  description: string;
  monthly_price: number;
  size_sqm: number;
  features: string[];
  is_available: boolean;
  photos: string[];
};

export type PropertySeed = {
  id: string;
  title: string;
  address: string;
  city: string;
  postal_code: string;
  description: string;
  common_amenities: string[];
  photos: string[];
  house_rules: string;
  rooms: RoomSeed[];
};

const HOUSE_RULES = [
  "No fumar en el piso.",
  "No se admiten mascotas.",
  "No se permiten fiestas.",
  "Silencio de 23:00 a 7:00.",
  "Mantén limpias las zonas comunes después de usarlas.",
  "Comunica las visitas con antelación.",
].join("\n");

const propertyPhoto = (slug: string, file: string) => `/images/properties/${slug}/${file}.jpg`;

const roomPhotos = (slug: string, room: number, order: number[]) =>
  order.map((number) => `/images/rooms/${slug}/habitacion-${room}/${number}.jpg`);

export const PROPERTIES: PropertySeed[] = [
  {
    id: "a990b0e5-d3fc-45f7-9b4b-e96d5e9e9b97",
    title: "Delicias Izquierda",
    address: "",
    city: "Madrid",
    postal_code: "",
    description:
      "Piso de 2º exterior en un edificio clásico, con 6 habitaciones de uso individual, cocina comedor y 2 baños completos con ducha. Todas las habitaciones tienen mesa de estudio y varias salen a balcón.",
    common_amenities: ["Cocina equipada", "Comedor", "2 baños completos con ducha", "Mesa de estudio", "Suelo de madera"],
    photos: [
      roomPhotos("delicias-izquierda", 1, [1])[0],
      propertyPhoto("delicias-izquierda", "entorno-1"),
      propertyPhoto("delicias-izquierda", "bano"),
      propertyPhoto("delicias-izquierda", "entorno-2"),
      propertyPhoto("delicias-izquierda", "edificio"),
      propertyPhoto("delicias-izquierda", "plano"),
    ],
    house_rules: HOUSE_RULES,
    rooms: [
      {
        id: "bbe076d4-2b09-4a14-9755-534c9e23ce96",
        name: "Habitación 1",
        description:
          "Habitación exterior con cama de matrimonio y puerta-balconera a un balcón con barandilla. Incluye mesa de estudio, silla y cortinas.",
        monthly_price: 520,
        size_sqm: 11,
        features: ["Uso individual", "Cama de matrimonio", "Exterior", "Balcón", "Mesa de estudio"],
        is_available: true,
        photos: roomPhotos("delicias-izquierda", 1, [1, 2, 3, 4]),
      },
      {
        id: "95d195c6-de92-4679-9566-479c5d10f5bd",
        name: "Habitación 2",
        description:
          "Habitación exterior y muy luminosa, con cama de matrimonio, salida a balcón y mesa de trabajo con silla y flexo.",
        monthly_price: 540,
        size_sqm: 12,
        features: ["Uso individual", "Cama de matrimonio", "Exterior", "Balcón", "Mesa de estudio"],
        is_available: true,
        photos: roomPhotos("delicias-izquierda", 2, [1, 2, 3]),
      },
      {
        id: "141845b8-e5bf-4739-9ec8-a6ac7f275d40",
        name: "Habitación 3",
        description:
          "Habitación exterior con puerta-balconera a un balcón, cama de matrimonio, armario, mesa de estudio con flexo y espejo.",
        monthly_price: 540,
        size_sqm: 12,
        features: ["Uso individual", "Cama de matrimonio", "Exterior", "Balcón", "Armario", "Mesa de estudio"],
        is_available: false,
        photos: roomPhotos("delicias-izquierda", 3, [1, 2, 3]),
      },
      {
        id: "7286bad0-fceb-4ffe-b114-2871cc6abd1a",
        name: "Habitación 4",
        description:
          "Habitación con cama de matrimonio, armario de tres puertas, espejo y mesa de estudio con silla y flexo.",
        monthly_price: 490,
        size_sqm: 10,
        features: ["Uso individual", "Cama de matrimonio", "Ventana", "Armario", "Mesa de estudio"],
        is_available: false,
        photos: roomPhotos("delicias-izquierda", 4, [1, 2, 3, 4]),
      },
      {
        id: "63e437d7-3132-4676-b701-b29b4a56e37f",
        name: "Habitación 5",
        description:
          "Habitación con cama individual, armario de dos puertas, ventana y mesa de estudio con silla y flexo.",
        monthly_price: 430,
        size_sqm: 8,
        features: ["Uso individual", "Cama individual", "Ventana", "Armario", "Mesa de estudio"],
        is_available: true,
        photos: roomPhotos("delicias-izquierda", 5, [2, 3, 1, 4]),
      },
      {
        id: "f87cc41c-d886-4568-9ca0-e12fbdf1db30",
        name: "Habitación 6",
        description: "Habitación con cama, armario de dos puertas y mesa de estudio con silla y flexo.",
        monthly_price: 430,
        size_sqm: 8,
        features: ["Uso individual", "Armario", "Mesa de estudio"],
        is_available: false,
        photos: roomPhotos("delicias-izquierda", 6, [2, 3, 1]),
      },
    ],
  },
  {
    id: "1d1b8b04-9318-4a04-b46c-e09c36403838",
    title: "Delicias Derecha",
    address: "",
    city: "Madrid",
    postal_code: "",
    description:
      "Piso de 2º exterior en un edificio clásico, con 6 habitaciones de uso individual, salón con sofá y televisión, cocina equipada y 2 baños completos con ducha. Todas las habitaciones tienen mesa de estudio y armario, y varias salen a balcón.",
    common_amenities: [
      "Salón con TV",
      "Cocina equipada",
      "Lavadora",
      "Horno y microondas",
      "2 baños completos con ducha",
      "Mesa de estudio",
      "Suelo de madera",
    ],
    photos: [
      roomPhotos("delicias-derecha", 3, [1])[0],
      propertyPhoto("delicias-derecha", "salon"),
      propertyPhoto("delicias-derecha", "cocina-1"),
      propertyPhoto("delicias-derecha", "cocina-2"),
      propertyPhoto("delicias-derecha", "bano"),
      propertyPhoto("delicias-derecha", "entorno-1"),
      propertyPhoto("delicias-derecha", "entorno-2"),
      propertyPhoto("delicias-derecha", "edificio"),
      propertyPhoto("delicias-derecha", "plano"),
    ],
    house_rules: HOUSE_RULES,
    rooms: [
      {
        id: "dfd0194c-3cae-4aee-a962-c4eef104add9",
        name: "Habitación 1",
        description:
          "Habitación exterior muy luminosa con cama individual, ventana doble, mesa de estudio con silla, espejo y armario.",
        monthly_price: 430,
        size_sqm: 8,
        features: ["Uso individual", "Cama individual", "Exterior", "Armario", "Mesa de estudio"],
        is_available: true,
        photos: roomPhotos("delicias-derecha", 1, [1, 2]),
      },
      {
        id: "418c6caf-7327-4b0d-a6c5-2f59ab2f1b12",
        name: "Habitación 2",
        description:
          "Habitación exterior con cama individual de cabecero de madera, ventana, mesa de estudio con silla, armario y espejo.",
        monthly_price: 430,
        size_sqm: 8,
        features: ["Uso individual", "Cama individual", "Exterior", "Armario", "Mesa de estudio"],
        is_available: false,
        photos: roomPhotos("delicias-derecha", 2, [1, 2]),
      },
      {
        id: "ae6241e9-f8cc-454a-82d3-270dd1875c33",
        name: "Habitación 3",
        description:
          "Habitación exterior amplia, con puerta-balconera, cama de matrimonio, armario de tres puertas, mesa de estudio y espejo de cuerpo entero. Techos altos con molduras.",
        monthly_price: 560,
        size_sqm: 13,
        features: ["Uso individual", "Cama de matrimonio", "Exterior", "Balcón", "Armario", "Mesa de estudio"],
        is_available: true,
        photos: roomPhotos("delicias-derecha", 3, [1, 2]),
      },
      {
        id: "c42f1dd9-0a94-4eee-aacd-2d99dd01f3dc",
        name: "Habitación 4",
        description:
          "Habitación exterior con puerta-balconera a un balcón con vistas a una calle arbolada, cama de matrimonio, armario y mesa con silla y flexo.",
        monthly_price: 540,
        size_sqm: 12,
        features: ["Uso individual", "Cama de matrimonio", "Exterior", "Balcón", "Armario", "Mesa de estudio"],
        is_available: true,
        photos: roomPhotos("delicias-derecha", 4, [1, 2, 3]),
      },
      {
        id: "f2b47026-317c-45c6-9be3-aa3d7465361e",
        name: "Habitación 5",
        description:
          "Habitación exterior con cama de matrimonio y puertas acristaladas que abren a un balcón con mesa y sillas.",
        monthly_price: 560,
        size_sqm: 12,
        features: ["Uso individual", "Cama de matrimonio", "Exterior", "Balcón", "Mesa de estudio"],
        is_available: false,
        photos: roomPhotos("delicias-derecha", 5, [1, 2]),
      },
      {
        id: "2c97b300-6976-4dd4-99fd-49c4a3a9dd67",
        name: "Habitación 6",
        description: "Habitación con cama de matrimonio y columna decorativa.",
        monthly_price: 470,
        size_sqm: 10,
        features: ["Uso individual", "Cama de matrimonio"],
        is_available: false,
        photos: roomPhotos("delicias-derecha", 6, [1]),
      },
    ],
  },
  {
    id: "3ff07609-e93b-4353-97a8-49b54f43f14e",
    title: "Antracita",
    address: "",
    city: "Madrid",
    postal_code: "",
    description:
      "Dúplex de 210 m² en dos plantas con 7 habitaciones: 4 dobles con baño privado, de uso individual o de pareja, y 3 individuales de uso exclusivamente individual con baño compartido. Cuenta con salón con comedor, cocina y dos terrazas.",
    common_amenities: [
      "Salón con comedor",
      "Cocina",
      "2 terrazas",
      "Baño privado en las habitaciones dobles",
      "5 cuartos de baño",
      "Dos plantas",
    ],
    photos: [propertyPhoto("antracita", "plano")],
    house_rules: HOUSE_RULES,
    rooms: [
      {
        id: "102ce6c6-691b-4cba-b045-267b51ffe83a",
        name: "Habitación 1",
        description:
          "Habitación doble con baño privado (ducha) en la planta superior, con salida directa a una terraza.",
        monthly_price: 750,
        size_sqm: 14,
        features: ["Cama de matrimonio", "Baño privado", "Terraza", "Uso individual o de pareja"],
        is_available: true,
        photos: [],
      },
      {
        id: "707d3a9d-2fa1-47cf-8e78-5a33e0847e33",
        name: "Habitación 2",
        description: "Habitación doble con baño privado en la planta superior, junto al salón.",
        monthly_price: 700,
        size_sqm: 12,
        features: ["Cama de matrimonio", "Baño privado", "Uso individual o de pareja"],
        is_available: false,
        photos: [],
      },
      {
        id: "8195ac30-324f-4260-beb7-78e827aa682c",
        name: "Habitación 3",
        description: "Habitación doble con baño privado en la planta inferior.",
        monthly_price: 690,
        size_sqm: 13,
        features: ["Cama de matrimonio", "Baño privado", "Armario", "Uso individual o de pareja"],
        is_available: false,
        photos: [],
      },
      {
        id: "e3bad614-8b73-447c-b44c-4697701b0be2",
        name: "Habitación 4",
        description: "Habitación doble con baño privado en la planta inferior.",
        monthly_price: 690,
        size_sqm: 14,
        features: ["Cama de matrimonio", "Baño privado", "Armario", "Uso individual o de pareja"],
        is_available: false,
        photos: [],
      },
      {
        id: "76442fd8-b0d7-4718-b7b3-2ee893bdb81a",
        name: "Habitación 5",
        description: "Habitación individual de uso exclusivamente individual con baño compartido en la planta inferior.",
        monthly_price: 450,
        size_sqm: 8,
        features: ["Cama individual", "Baño compartido", "Uso individual"],
        is_available: true,
        photos: [],
      },
      {
        id: "c306e333-4304-4d2d-945a-a915909746e5",
        name: "Habitación 6",
        description: "Habitación individual de uso exclusivamente individual con baño compartido en la planta inferior.",
        monthly_price: 450,
        size_sqm: 8,
        features: ["Cama individual", "Baño compartido", "Uso individual"],
        is_available: false,
        photos: [],
      },
      {
        id: "88373218-cdde-4f7a-9323-c2d169b00138",
        name: "Habitación 7",
        description:
          "Habitación individual de uso exclusivamente individual con baño compartido, armario y mesa de estudio, en la planta inferior.",
        monthly_price: 470,
        size_sqm: 9,
        features: ["Cama individual", "Baño compartido", "Uso individual", "Armario", "Mesa de estudio"],
        is_available: true,
        photos: [],
      },
    ],
  },
  {
    id: "1cf41477-0534-4892-8cb6-8a4bddde5cfc",
    title: "Cartagena",
    address: "",
    city: "Madrid",
    postal_code: "",
    description:
      "Piso con 2 habitaciones de uso individual, salón comedor, cocina y baño completo con bañera. Las habitaciones tienen armario y ventana.",
    common_amenities: ["Salón comedor", "Cocina", "Baño completo con bañera", "Armarios", "Radiadores"],
    photos: [propertyPhoto("cartagena", "plano")],
    house_rules: HOUSE_RULES,
    rooms: [
      {
        id: "1bb1228e-abfc-461c-9b8e-a238f795e673",
        name: "Habitación 1",
        description: "Habitación con armario y ventana exterior.",
        monthly_price: 480,
        size_sqm: 11,
        features: ["Uso individual", "Armario", "Ventana"],
        is_available: true,
        photos: [],
      },
      {
        id: "c33074da-1d0b-4592-bad0-f70e46c68a53",
        name: "Habitación 2",
        description: "Habitación con armario, ventana exterior y radiador.",
        monthly_price: 420,
        size_sqm: 8,
        features: ["Uso individual", "Armario", "Ventana", "Radiador"],
        is_available: false,
        photos: [],
      },
    ],
  },
];
