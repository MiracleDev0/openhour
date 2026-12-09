// The sample businesses visitors can try. Fictional people; naira prices.
// Every business has an owner, a manager and three staff, all bookable.

export type DemoService = {
  name: string;
  description: string;
  durationMin: number;
  /** In naira; stored as kobo. */
  price: number;
  deposit?: number;
  bufferAfterMin?: number;
};

/** [weekday 1 = Monday … 7 = Sunday, from "HH:MM", to "HH:MM"]. */
export type DemoHours = [number, string, string][];

export type DemoPerson = {
  name: string;
  hours: DemoHours;
  /** Which services, by name; all of them if left out. */
  services?: string[];
};

export type DemoBusiness = {
  slug: string;
  name: string;
  about: string;
  address: string;
  phone: string;
  slotIntervalMin: number;
  minNoticeMin: number;
  cancelWindowHours: number;
  services: DemoService[];
  owner: DemoPerson;
  manager: DemoPerson;
  staff: DemoPerson[];
  /** First names for customers; surnames come from SURNAMES. */
  customers: string[];
};

const weekdays = (from: string, to: string, days = [1, 2, 3, 4, 5]) =>
  days.map((d): [number, string, string] => [d, from, to]);

export const SURNAMES = [
  "Adeyemi",
  "Okonkwo",
  "Bello",
  "Eze",
  "Ogunleye",
  "Nwachukwu",
  "Ibrahim",
  "Afolabi",
  "Okafor",
  "Abubakar",
  "Olatunji",
  "Umeh",
  "Danjuma",
  "Fashola",
  "Obi",
  "Akande",
];

export const DEMO_BUSINESSES: DemoBusiness[] = [
  {
    slug: "toye-glam",
    name: "Toye Glam",
    about:
      "Make-up for every occasion: soft and full glam, bridal, editorial shoots, and we come to you.",
    address: "14 Admiralty Way, Lekki Phase 1, Lagos",
    phone: "0812 555 0147",
    slotIntervalMin: 30,
    minNoticeMin: 120,
    cancelWindowHours: 24,
    services: [
      {
        name: "Soft glam",
        description: "Natural, polished make-up for everyday and events.",
        durationMin: 60,
        price: 35_000,
      },
      {
        name: "Full glam",
        description: "Lashes, contour and a long-wear finish.",
        durationMin: 90,
        price: 55_000,
        deposit: 20_000,
      },
      {
        name: "Bridal glam",
        description: "Trial look included on the day, plus touch-up kit.",
        durationMin: 150,
        price: 200_000,
        deposit: 80_000,
      },
      {
        name: "Editorial and photoshoot glam",
        description: "Camera-ready make-up, adjusted between looks.",
        durationMin: 120,
        price: 80_000,
        deposit: 30_000,
      },
      {
        name: "Gele tying",
        description: "Any style, with your own fabric.",
        durationMin: 30,
        price: 12_000,
      },
      {
        name: "Home service glam",
        description: "Full glam at your home or venue within Lagos.",
        durationMin: 120,
        price: 100_000,
        deposit: 40_000,
        bufferAfterMin: 60,
      },
    ],
    owner: {
      name: "Toye",
      hours: weekdays("10:00", "18:00", [2, 3, 4, 5, 6]),
    },
    manager: {
      name: "Funmi Okoro",
      hours: weekdays("09:00", "17:00", [1, 2, 3, 4, 5, 6]),
    },
    staff: [
      {
        name: "Ife Balogun",
        hours: weekdays("09:00", "18:00", [1, 2, 3, 4, 5]),
        services: ["Soft glam", "Full glam", "Gele tying", "Home service glam"],
      },
      {
        name: "Zainab Musa",
        hours: weekdays("11:00", "19:00", [3, 4, 5, 6, 7]),
      },
      {
        name: "Chidinma Eze",
        hours: weekdays("08:00", "16:00", [1, 2, 4, 5, 6]),
        services: [
          "Soft glam",
          "Full glam",
          "Bridal glam",
          "Editorial and photoshoot glam",
        ],
      },
    ],
    customers: [
      "Adaeze",
      "Temi",
      "Ronke",
      "Halima",
      "Nneka",
      "Yewande",
      "Sade",
      "Amaka",
      "Fola",
      "Bukola",
      "Chiamaka",
      "Hauwa",
      "Ireti",
      "Kike",
      "Ebere",
      "Tolu",
    ],
  },
  {
    slug: "grace-line",
    name: "Grace Line",
    about:
      "Ready-to-wear and made-to-measure fashion. Come in for a fitting, or let us take your measurements and make it for you.",
    address: "3 Awolowo Road, Ikoyi, Lagos",
    phone: "0813 555 0192",
    slotIntervalMin: 15,
    minNoticeMin: 60,
    cancelWindowHours: 24,
    services: [
      {
        name: "Ready-to-wear fitting",
        description: "Try pieces from the current collection in store.",
        durationMin: 30,
        price: 50_000,
        deposit: 25_000,
      },
      {
        name: "Made-to-measure consultation",
        description:
          "Talk through the design and fabric, and we take your measurements.",
        durationMin: 60,
        price: 250_000,
        deposit: 100_000,
      },
      {
        name: "Measurement session",
        description: "Measurements only, for a design you've already agreed.",
        durationMin: 30,
        price: 100_000,
        deposit: 50_000,
      },
      {
        name: "Follow-up fitting",
        description: "Try the piece in progress so we can adjust it.",
        durationMin: 45,
        price: 75_000,
      },
      {
        name: "Bridal and asoebi consultation",
        description: "For the bride and the party, with fabric guidance.",
        durationMin: 90,
        price: 500_000,
        deposit: 200_000,
      },
      {
        name: "Alterations drop-off",
        description: "Hems, taking in and letting out. Ready in a week.",
        durationMin: 15,
        price: 40_000,
      },
    ],
    owner: {
      name: "Gracey",
      hours: weekdays("10:00", "17:00", [1, 3, 5, 6]),
      services: [
        "Made-to-measure consultation",
        "Bridal and asoebi consultation",
        "Follow-up fitting",
      ],
    },
    manager: {
      name: "Bisi Lawal",
      hours: weekdays("09:00", "18:00", [1, 2, 3, 4, 5, 6]),
    },
    staff: [
      {
        name: "Tobi Ajayi",
        hours: weekdays("09:00", "17:00"),
        services: [
          "Measurement session",
          "Follow-up fitting",
          "Alterations drop-off",
          "Made-to-measure consultation",
        ],
      },
      {
        name: "Halima Bello",
        hours: weekdays("10:00", "19:00", [2, 3, 4, 5, 6]),
        services: [
          "Ready-to-wear fitting",
          "Alterations drop-off",
          "Measurement session",
        ],
      },
      {
        name: "Kunle Oyelaran",
        hours: weekdays("12:00", "20:00", [1, 2, 3, 4, 5, 6]),
        services: [
          "Ready-to-wear fitting",
          "Follow-up fitting",
          "Measurement session",
        ],
      },
    ],
    customers: [
      "Ifeoma",
      "Bola",
      "Kemi",
      "Aisha",
      "Uche",
      "Funke",
      "Ngozi",
      "Tobi",
      "Zara",
      "Lola",
      "Ijeoma",
      "Simi",
      "Dami",
      "Rukky",
      "Ada",
      "Mojisola",
    ],
  },
  {
    slug: "edge-and-fade",
    name: "Edge & Fade",
    about: "Cuts, fades and beard work. Walk in, or book to skip the queue.",
    address: "22 Allen Avenue, Ikeja, Lagos",
    phone: "0814 555 0163",
    slotIntervalMin: 15,
    minNoticeMin: 30,
    cancelWindowHours: 2,
    services: [
      {
        name: "Haircut",
        description: "Any style, finished with a line-up.",
        durationMin: 30,
        price: 5_000,
      },
      {
        name: "Haircut and beard",
        description: "Cut plus beard shape and hot towel.",
        durationMin: 45,
        price: 8_000,
      },
      {
        name: "Kids' cut",
        description: "Under 12s.",
        durationMin: 20,
        price: 3_000,
      },
      {
        name: "Line-up",
        description: "Edges and neck only.",
        durationMin: 15,
        price: 2_000,
      },
      {
        name: "Beard trim",
        description: "Shape, trim and oil.",
        durationMin: 15,
        price: 2_500,
      },
      {
        name: "Dreadlock retwist",
        description: "Retwist and style.",
        durationMin: 90,
        price: 15_000,
        deposit: 5_000,
      },
    ],
    owner: {
      name: "Segun Alabi",
      hours: weekdays("09:00", "19:00", [1, 2, 3, 4, 5, 6]),
    },
    manager: {
      name: "Musa Ibrahim",
      hours: weekdays("10:00", "20:00", [2, 3, 4, 5, 6, 7]),
    },
    staff: [
      {
        name: "Emeka Nnaji",
        hours: weekdays("08:00", "17:00", [1, 2, 3, 4, 5, 6]),
      },
      {
        name: "Dayo Ogun",
        hours: [
          ...weekdays("12:00", "20:00", [3, 4, 5, 6]),
          [7, "12:00", "18:00"],
        ],
        services: ["Haircut", "Haircut and beard", "Line-up", "Beard trim"],
      },
      {
        name: "Femi Adeleke",
        hours: weekdays("09:00", "18:00", [1, 2, 4, 5, 6]),
        services: ["Haircut", "Kids' cut", "Line-up", "Dreadlock retwist"],
      },
    ],
    customers: [
      "Chinedu",
      "Tunde",
      "Ibrahim",
      "Kayode",
      "Obinna",
      "Seun",
      "Yusuf",
      "Ade",
      "Gbenga",
      "Emeka",
      "Wale",
      "Kelechi",
      "Bayo",
      "Sani",
      "Dapo",
      "Nonso",
    ],
  },
  {
    slug: "restore-physio",
    name: "Restore Physio",
    about:
      "Physiotherapy for back and neck pain, sports injuries and recovery after surgery.",
    address: "5 Bourdillon Road, Ikoyi, Lagos",
    phone: "0815 555 0128",
    slotIntervalMin: 15,
    minNoticeMin: 240,
    cancelWindowHours: 24,
    services: [
      {
        name: "Initial assessment",
        description: "History, examination and a treatment plan.",
        durationMin: 60,
        price: 25_000,
        deposit: 10_000,
        bufferAfterMin: 15,
      },
      {
        name: "Follow-up session",
        description: "Treatment and exercises, following your plan.",
        durationMin: 45,
        price: 18_000,
        bufferAfterMin: 15,
      },
      {
        name: "Sports massage",
        description: "Deep tissue work for training and recovery.",
        durationMin: 60,
        price: 20_000,
        bufferAfterMin: 15,
      },
      {
        name: "Back and neck pain clinic",
        description: "Focused treatment for back and neck pain.",
        durationMin: 45,
        price: 18_000,
        bufferAfterMin: 15,
      },
      {
        name: "Post-surgery rehab",
        description: "Guided rehabilitation after an operation.",
        durationMin: 60,
        price: 22_000,
        deposit: 5_000,
        bufferAfterMin: 15,
      },
    ],
    owner: {
      name: "Kemi Fashola",
      hours: weekdays("09:00", "16:00", [1, 2, 3, 4]),
      services: [
        "Initial assessment",
        "Post-surgery rehab",
        "Follow-up session",
      ],
    },
    manager: {
      name: "Ngozi Uche",
      hours: weekdays("08:00", "17:00"),
    },
    staff: [
      {
        name: "Adaeze Obi",
        hours: weekdays("08:00", "16:00"),
      },
      {
        name: "Yusuf Garba",
        hours: weekdays("10:00", "19:00", [1, 2, 3, 4, 5, 6]),
        services: [
          "Sports massage",
          "Follow-up session",
          "Back and neck pain clinic",
        ],
      },
      {
        name: "Lola Martins",
        hours: weekdays("12:00", "20:00", [2, 3, 4, 5, 6]),
        services: [
          "Initial assessment",
          "Follow-up session",
          "Back and neck pain clinic",
          "Sports massage",
        ],
      },
    ],
    customers: [
      "Babatunde",
      "Chioma",
      "Femi",
      "Grace",
      "Hassan",
      "Joy",
      "Kunle",
      "Mary",
      "Olu",
      "Patience",
      "Rasheed",
      "Stella",
      "Victor",
      "Esther",
      "Daniel",
      "Blessing",
    ],
  },
];
