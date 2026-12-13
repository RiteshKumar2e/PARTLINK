/**
 * Indian states and union territories, each with its main cities and industrial towns.
 * The city lists are suggestions only: any other town or industrial area can still be typed.
 */
export const INDIA_STATES: Record<string, string[]> = {
  'Andhra Pradesh': ['Visakhapatnam', 'Vijayawada', 'Guntur', 'Nellore', 'Kurnool', 'Tirupati', 'Kakinada', 'Rajahmundry', 'Kadapa', 'Anantapur', 'Eluru', 'Ongole', 'Sri City', 'Chittoor'],
  'Arunachal Pradesh': ['Itanagar', 'Naharlagun', 'Pasighat', 'Tawang', 'Ziro', 'Bomdila', 'Tezu'],
  Assam: ['Guwahati', 'Dibrugarh', 'Silchar', 'Jorhat', 'Tezpur', 'Nagaon', 'Tinsukia', 'Bongaigaon', 'Duliajan', 'Digboi'],
  Bihar: ['Patna', 'Gaya', 'Bhagalpur', 'Muzaffarpur', 'Darbhanga', 'Purnia', 'Begusarai', 'Hajipur', 'Barauni', 'Bihta', 'Arrah'],
  Chhattisgarh: ['Raipur', 'Bhilai', 'Durg', 'Bilaspur', 'Korba', 'Raigarh', 'Rajnandgaon', 'Jagdalpur', 'Ambikapur'],
  Goa: ['Panaji', 'Margao', 'Vasco da Gama', 'Mapusa', 'Ponda', 'Verna', 'Kundaim'],
  Gujarat: ['Ahmedabad', 'Surat', 'Vadodara', 'Rajkot', 'Bhavnagar', 'Jamnagar', 'Gandhinagar', 'Ankleshwar', 'Vapi', 'Bharuch', 'Morbi', 'Mehsana', 'Sanand', 'Hazira', 'Dahej', 'Anand', 'Junagadh', 'Gandhidham'],
  Haryana: ['Gurugram', 'Faridabad', 'Manesar', 'Panipat', 'Sonipat', 'Rohtak', 'Hisar', 'Karnal', 'Ambala', 'Bahadurgarh', 'Rewari', 'Dharuhera', 'Yamunanagar', 'Bawal'],
  'Himachal Pradesh': ['Shimla', 'Baddi', 'Solan', 'Nalagarh', 'Parwanoo', 'Mandi', 'Dharamshala', 'Kangra', 'Una', 'Paonta Sahib'],
  Jharkhand: ['Ranchi', 'Jamshedpur', 'Dhanbad', 'Bokaro Steel City', 'Adityapur', 'Hazaribagh', 'Deoghar', 'Giridih', 'Ramgarh', 'Chaibasa', 'Seraikela'],
  Karnataka: ['Bengaluru', 'Mysuru', 'Hubballi', 'Dharwad', 'Mangaluru', 'Belagavi', 'Kalaburagi', 'Ballari', 'Tumakuru', 'Shivamogga', 'Davanagere', 'Hosur Road', 'Peenya', 'Bommasandra', 'Narasapura', 'Hassan'],
  Kerala: ['Kochi', 'Thiruvananthapuram', 'Kozhikode', 'Thrissur', 'Kollam', 'Kannur', 'Palakkad', 'Alappuzha', 'Kottayam', 'Kakkanad'],
  'Madhya Pradesh': ['Indore', 'Bhopal', 'Jabalpur', 'Gwalior', 'Ujjain', 'Pithampur', 'Dewas', 'Sagar', 'Satna', 'Ratlam', 'Mandideep', 'Rewa', 'Katni'],
  Maharashtra: ['Mumbai', 'Pune', 'Nagpur', 'Nashik', 'Aurangabad', 'Thane', 'Navi Mumbai', 'Pimpri-Chinchwad', 'Chakan', 'Ranjangaon', 'Talegaon', 'Kolhapur', 'Solapur', 'Satara', 'Ahmednagar', 'Jalgaon', 'Amravati', 'Bhiwandi', 'Taloja', 'Butibori', 'Sangli'],
  Manipur: ['Imphal', 'Thoubal', 'Bishnupur', 'Churachandpur', 'Kakching'],
  Meghalaya: ['Shillong', 'Tura', 'Jowai', 'Byrnihat', 'Nongpoh'],
  Mizoram: ['Aizawl', 'Lunglei', 'Champhai', 'Kolasib', 'Serchhip'],
  Nagaland: ['Kohima', 'Dimapur', 'Mokokchung', 'Tuensang', 'Wokha'],
  Odisha: ['Bhubaneswar', 'Cuttack', 'Rourkela', 'Sambalpur', 'Berhampur', 'Angul', 'Jharsuguda', 'Kalinganagar', 'Paradip', 'Balasore', 'Talcher', 'Jajpur'],
  Punjab: ['Ludhiana', 'Amritsar', 'Jalandhar', 'Mohali', 'Patiala', 'Bathinda', 'Rajpura', 'Phagwara', 'Mandi Gobindgarh', 'Hoshiarpur', 'Pathankot'],
  Rajasthan: ['Jaipur', 'Jodhpur', 'Udaipur', 'Kota', 'Ajmer', 'Bikaner', 'Bhiwadi', 'Alwar', 'Neemrana', 'Bhilwara', 'Sikar', 'Pali', 'Chittorgarh'],
  Sikkim: ['Gangtok', 'Namchi', 'Rangpo', 'Mangan', 'Gyalshing'],
  'Tamil Nadu': ['Chennai', 'Coimbatore', 'Madurai', 'Tiruchirappalli', 'Salem', 'Tiruppur', 'Hosur', 'Erode', 'Vellore', 'Tirunelveli', 'Thoothukudi', 'Sriperumbudur', 'Oragadam', 'Ambattur', 'Guindy', 'Ranipet', 'Karur', 'Krishnagiri'],
  Telangana: ['Hyderabad', 'Secunderabad', 'Warangal', 'Karimnagar', 'Nizamabad', 'Khammam', 'Ramagundam', 'Patancheru', 'Medchal', 'Shamshabad', 'Jeedimetla', 'Sangareddy'],
  Tripura: ['Agartala', 'Udaipur', 'Dharmanagar', 'Kailashahar', 'Belonia'],
  'Uttar Pradesh': ['Lucknow', 'Kanpur', 'Noida', 'Greater Noida', 'Ghaziabad', 'Agra', 'Varanasi', 'Prayagraj', 'Meerut', 'Aligarh', 'Bareilly', 'Moradabad', 'Gorakhpur', 'Jhansi', 'Saharanpur', 'Mathura', 'Firozabad', 'Unnao'],
  Uttarakhand: ['Dehradun', 'Haridwar', 'Rudrapur', 'Roorkee', 'Haldwani', 'Kashipur', 'Pantnagar', 'Sitarganj', 'Rishikesh'],
  'West Bengal': ['Kolkata', 'Howrah', 'Durgapur', 'Asansol', 'Siliguri', 'Haldia', 'Kharagpur', 'Bardhaman', 'Kalyani', 'Salt Lake', 'Barasat', 'Hooghly'],
  'Andaman and Nicobar Islands': ['Port Blair', 'Car Nicobar', 'Mayabunder', 'Diglipur'],
  Chandigarh: ['Chandigarh'],
  'Dadra and Nagar Haveli and Daman and Diu': ['Silvassa', 'Daman', 'Diu', 'Naroli', 'Dadra'],
  Delhi: ['New Delhi', 'Delhi', 'Okhla', 'Naraina', 'Mayapuri', 'Narela', 'Bawana', 'Wazirpur', 'Mundka', 'Patparganj'],
  'Jammu and Kashmir': ['Srinagar', 'Jammu', 'Kathua', 'Samba', 'Anantnag', 'Baramulla', 'Udhampur'],
  Ladakh: ['Leh', 'Kargil'],
  Lakshadweep: ['Kavaratti', 'Agatti', 'Minicoy'],
  Puducherry: ['Puducherry', 'Karaikal', 'Mahe', 'Yanam'],
};

export const STATE_NAMES = Object.keys(INDIA_STATES).sort((a, b) => a.localeCompare(b));

/** Common abbreviations people type (e.g. "JH", "MH") mapped to the full state name. */
const ABBREVIATIONS: Record<string, string> = {
  AP: 'Andhra Pradesh', AR: 'Arunachal Pradesh', AS: 'Assam', BR: 'Bihar', CG: 'Chhattisgarh', CT: 'Chhattisgarh',
  GA: 'Goa', GJ: 'Gujarat', HR: 'Haryana', HP: 'Himachal Pradesh', JH: 'Jharkhand', KA: 'Karnataka', KL: 'Kerala',
  MP: 'Madhya Pradesh', MH: 'Maharashtra', MN: 'Manipur', ML: 'Meghalaya', MZ: 'Mizoram', NL: 'Nagaland', OD: 'Odisha',
  OR: 'Odisha', PB: 'Punjab', RJ: 'Rajasthan', SK: 'Sikkim', TN: 'Tamil Nadu', TS: 'Telangana', TG: 'Telangana',
  TR: 'Tripura', UP: 'Uttar Pradesh', UK: 'Uttarakhand', UT: 'Uttarakhand', WB: 'West Bengal', AN: 'Andaman and Nicobar Islands',
  CH: 'Chandigarh', DN: 'Dadra and Nagar Haveli and Daman and Diu', DD: 'Dadra and Nagar Haveli and Daman and Diu',
  DL: 'Delhi', JK: 'Jammu and Kashmir', LA: 'Ladakh', LD: 'Lakshadweep', PY: 'Puducherry',
};

const squash = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');

/** Maps whatever was stored or typed ("JH", "jharkhand", "NCT of Delhi") to a known state name, if any. */
export function matchState(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  const abbr = ABBREVIATIONS[v.toUpperCase()];
  if (abbr) return abbr;
  const s = squash(v);
  return STATE_NAMES.find((n) => squash(n) === s) ?? STATE_NAMES.find((n) => s.endsWith(squash(n))) ?? null;
}

export const isIndia = (country: string) => /^\s*(india|bharat|in)\s*$/i.test(country);
