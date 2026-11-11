/** The 64 districts of Bangladesh, grouped by division. Names use the common English spelling. */
export const DIVISIONS: { division: string; districts: string[] }[] = [
  { division: "Barishal", districts: ["Barguna", "Barishal", "Bhola", "Jhalokati", "Patuakhali", "Pirojpur"] },
  { division: "Chattogram", districts: ["Bandarban", "Brahmanbaria", "Chandpur", "Chattogram", "Cox's Bazar", "Cumilla", "Feni", "Khagrachhari", "Lakshmipur", "Noakhali", "Rangamati"] },
  { division: "Dhaka", districts: ["Dhaka", "Faridpur", "Gazipur", "Gopalganj", "Kishoreganj", "Madaripur", "Manikganj", "Munshiganj", "Narayanganj", "Narsingdi", "Rajbari", "Shariatpur", "Tangail"] },
  { division: "Khulna", districts: ["Bagerhat", "Chuadanga", "Jashore", "Jhenaidah", "Khulna", "Kushtia", "Magura", "Meherpur", "Narail", "Satkhira"] },
  { division: "Mymensingh", districts: ["Jamalpur", "Mymensingh", "Netrokona", "Sherpur"] },
  { division: "Rajshahi", districts: ["Bogura", "Chapainawabganj", "Joypurhat", "Naogaon", "Natore", "Pabna", "Rajshahi", "Sirajganj"] },
  { division: "Rangpur", districts: ["Dinajpur", "Gaibandha", "Kurigram", "Lalmonirhat", "Nilphamari", "Panchagarh", "Rangpur", "Thakurgaon"] },
  { division: "Sylhet", districts: ["Habiganj", "Moulvibazar", "Sunamganj", "Sylhet"] },
];

export const DISTRICTS: string[] = DIVISIONS.flatMap((d) => d.districts).sort((a, b) => a.localeCompare(b));

const normalize = (value: string) => value.trim().toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, " ");

const byName = new Map<string, { name: string; division: string }>(
  DIVISIONS.flatMap((d) => d.districts.map((name) => [normalize(name), { name, division: d.division }] as const)),
);

/** The canonical district (and its division) for a typed or selected name, or null when it is not one of the 64. */
export function findDistrict(input: string | null | undefined): { name: string; division: string } | null {
  if (!input) return null;
  return byName.get(normalize(input)) ?? null;
}
