import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import type { PrismaClient } from '@prisma/client';

export const PLACEHOLDER_NUTRITION_NOTE =
  'Placeholder nutrition estimate; not verified against a primary food-composition source.';

const DIETS = [
  'VEGAN_JAIN',
  'VEGAN',
  'LACTO_JAIN',
  'LACTO',
  'EGG',
  'NONVEG',
] as const;
const UNITS = [
  'katori',
  'piece',
  'plate',
  'spoon',
  'glass',
  'handful',
  'g',
  'ml',
] as const;
const RowSchema = z
  .object({
    slug: z.string().min(1),
    nameEn: z.string().min(1),
    nameHi: z.string().min(1),
    nameMr: z.string().min(1),
    aliases: z.string(),
    energyKcal: z.coerce.number().nonnegative(),
    proteinG: z.coerce.number().nonnegative(),
    carbsG: z.coerce.number().nonnegative(),
    fatG: z.coerce.number().nonnegative(),
    fiberG: z.coerce.number().nonnegative(),
    unitName: z.enum(UNITS),
    gramsPerUnit: z.coerce.number().positive(),
    diet: z.enum(DIETS),
  })
  .strict();
type Row = z.infer<typeof RowSchema>;

const DATA = `slug|nameEn|nameHi|nameMr|aliases|energyKcal|proteinG|carbsG|fatG|fiberG|unitName|gramsPerUnit|diet
misal|Misal|मिसळ|मिसळ|misal usal~misal curry|135|6|18|5|4|katori|180|VEGAN
usal|Usal|उसळ|उसळ|matki usal~sprouted usal|125|8|18|2.5|6|katori|180|VEGAN_JAIN
pav|Pav|पाव|पाव|ladi pav bread~dinner roll|285|8|55|4|2|piece|50|VEGAN_JAIN
ladi-pav|Ladi pav|लादी पाव|लादी पाव|mumbai pav~pav bun|285|8|55|4|2|piece|50|VEGAN_JAIN
vada-pav|Vada pav|वड़ा पाव|वडा पाव|batata vada pav~mumbai burger|275|6|35|12|3|piece|160|VEGAN
batata-vada|Batata vada|बटाटा वडा|बटाटा वडा|aloo vada~potato fritter|250|4|32|11|3|piece|80|VEGAN

dabeli|Dabeli|दाबेली|दाबेली|kutchi dabeli~double roti|250|6|37|8|3|piece|150|LACTO
bhel-puri|Bhel puri|भेल पूरी|भेळपुरी|bhel~bhel|200|5|32|6|4|plate|150|VEGAN
sev-puri|Sev puri|सेव पूरी|शेवपुरी|sev puri chaat|245|5|32|11|4|plate|180|VEGAN
pani-puri|Pani puri|पानी पूरी|पाणीपुरी|golgappa~puchka|230|5|35|7|3|plate|150|VEGAN
farsan|Farsan|फरसाण|फरसाण|mix farsan~gujarati farsan|450|10|50|23|5|spoon|15|VEGAN
sev|Sev|सेव|शेव|nylon sev~gram flour noodles|550|20|35|35|4|spoon|15|VEGAN
kanda-poha|Kanda poha|कांदा पोहा|कांदा पोहे|onion poha~pohe|170|4|27|5|3|plate|200|VEGAN
dadpe-poha|Dadpe pohe|दडपे पोहे|दडपे पोहे|dadpe poha|190|4|30|6|4|plate|200|VEGAN
tarri-poha|Tarri poha|तरी पोहा|तर्री पोहे|nagpuri tarri poha|175|6|25|5|4|plate|240|VEGAN
sabudana-khichdi|Sabudana khichdi|साबूदाणा खिचडी|साबुदाणा खिचडी|sago khichdi~sabudana|210|3|38|6|2|plate|220|VEGAN_JAIN
thalipeeth|Thalipeeth|थालीपीठ|थालीपीठ|bhajani thalipeeth|250|8|38|7|6|piece|90|VEGAN
jowar-bhakri|Jowar bhakri|ज्वारीची भाकरी|ज्वारीची भाकरी|sorghum bhakri|180|5|38|2|6|piece|90|VEGAN_JAIN
bajra-bhakri|Bajra bhakri|बाजरीची भाकरी|बाजरीची भाकरी|pearl millet bhakri|190|6|38|3|8|piece|90|VEGAN_JAIN
pithla|Pithla|पिठलं|पिठलं|besan pithla~pitla|130|7|16|4|5|katori|150|VEGAN
zunka|Zunka|झुणका|झुणका|jhunka|160|10|18|5|6|katori|150|VEGAN
puran-poli|Puran poli|पुरणपोळी|पुरणपोळी|puran poli sweet flatbread|310|7|55|7|5|piece|100|LACTO
ukadiche-modak|Ukadiche modak|उकडीचे मोदक|उकडीचे मोदक|steamed modak~ukadiche modak|230|4|45|4|2|piece|50|VEGAN_JAIN
kanda-bhaji|Kanda bhaji|कांदा भजी|कांदा भजी|onion bhaji~kanda pakoda|280|6|35|12|4|plate|150|VEGAN
batata-bhaji|Batata bhaji|बटाटा भाजी|बटाटा भाजी|dry potato curry~batata sabzi|130|2.5|23|3.5|3|katori|150|VEGAN_JAIN
bharli-vangi|Bharli vangi|भरली वांगी|भरली वांगी|stuffed brinjal maharashtrian|160|4|14|10|5|katori|180|VEGAN_JAIN
amti|Amti|आमटी|आमटी|maharashtrian amti dal|90|4|13|2|3|katori|150|VEGAN_JAIN
varan-bhaat|Varan bhaat|वरण भात|वरण भात|varan bhat~dal rice maharashtrian|120|3.5|23|2|1|plate|250|VEGAN_JAIN
kothimbir-vadi|Kothimbir vadi|कोथिंबीर वडी|कोथिंबीर वडी|coriander vadi|240|8|30|9|5|piece|60|VEGAN
solkadhi|Solkadhi|सोलकढी|सोलकढी|kokum coconut drink|45|1.5|7|1|1|glass|200|VEGAN_JAIN

aloo-paratha|Aloo paratha|आलू पराठा|बटाटा पराठा|potato paratha~aloo parantha|260|6|40|8|5|piece|120|LACTO
gobi-paratha|Gobi paratha|गोभी पराठा|फुलकोबी पराठा|cauliflower paratha|240|6|39|6|5|piece|120|LACTO
chole-bhature|Chole bhature|छोले भटूरे|छोले भटुरे|chana bhatura combo|250|8|35|9|5|plate|300|VEGAN
bhature|Bhature|भटूरे|भटुरे|bhatura|330|7|45|13|2|piece|100|VEGAN
amritsari-chole|Amritsari chole|अमृतसरी छोले|अमृतसरी छोले|pindi chole|160|8|22|5|6|katori|180|VEGAN
dal-fry|Dal fry|दाल फ्राई|डाळ फ्राय|toor dal fry|140|7|16|5|4|katori|160|LACTO
dal-bukhara|Dal bukhara|दाल बुखारा|डाळ बुखारा|black lentil dal|165|8|18|7|5|katori|180|LACTO
butter-chicken|Butter chicken|बटर चिकन|बटर चिकन|murgh makhani|190|14|5|12|1|katori|180|NONVEG
tandoori-chicken|Tandoori chicken|तंदूरी चिकन|तंदुरी चिकन|tandoori murgh|165|25|2|6|0.5|piece|120|NONVEG
chicken-tikka|Chicken tikka|चिकन टिक्का|चिकन टिक्का|murgh tikka|180|27|4|6|1|piece|100|NONVEG
chicken-biryani|Chicken biryani|चिकन बिरयानी|चिकन बिर्याणी|murgh biryani|180|10|24|5|1|plate|300|NONVEG
mutton-biryani|Mutton biryani|मटन बिरयानी|मटण बिर्याणी|lamb biryani|200|12|22|8|1|plate|300|NONVEG
keema-matar|Keema matar|कीमा मटर|कीमा मटार|minced meat peas curry|190|14|8|12|2|katori|180|NONVEG
fish-curry|Fish curry|फिश करी|माशाची आमटी|machhi curry|135|14|4|7|0.5|katori|180|NONVEG
malai-kofta|Malai kofta|मलाई कोफ्ता|मलाई कोफ्ता|cream kofta curry|220|6|20|13|3|katori|180|LACTO
navratan-korma|Navratan korma|नवरत्न कोरमा|नवरत्न कोरमा|vegetable korma|170|5|20|8|3|katori|180|LACTO
shahi-paneer|Shahi paneer|शाही पनीर|शाही पनीर|paneer shahi|210|9|8|16|1|katori|180|LACTO
matar-paneer|Matar paneer|मटर पनीर|मटार पनीर|peas paneer curry|160|9|12|8|3|katori|180|LACTO
aloo-gobi|Aloo gobi|आलू गोभी|बटाटा फ्लॉवर|potato cauliflower curry|130|3|18|5|4|katori|180|VEGAN_JAIN
baingan-bharta|Baingan bharta|बैंगन भरता|वांग्याचे भरीत|roasted eggplant mash|120|3|12|7|5|katori|180|VEGAN
palak-corn|Palak corn|पालक कॉर्न|पालक मका|spinach corn curry|130|4|13|7|3|katori|180|LACTO
makki-roti|Makki roti|मक्की की रोटी|मक्याची भाकरी|maize flatbread|230|5|43|4|6|piece|80|VEGAN_JAIN
missi-roti|Missi roti|मिस्सी रोटी|मिस्सी पोळी|besan wheat roti|280|10|43|7|7|piece|70|VEGAN_JAIN
naan|Naan|नान|नान|tandoori naan|290|9|50|5|2|piece|90|LACTO
garlic-naan|Garlic naan|गार्लिक नान|लसूण नान|garlic butter naan|300|9|49|6|2|piece|95|LACTO
kulcha|Kulcha|कुलचा|कुलचा|amritsari kulcha|280|8|45|7|2|piece|90|LACTO
kachori|Kachori|कचौरी|कचोरी|dal kachori|380|8|43|19|4|piece|70|VEGAN
raj-kachori|Raj kachori|राज कचौरी|राज कचोरी|rajasthani kachori chaat|260|7|35|11|5|piece|180|LACTO
jalebi|Jalebi|जलेबी|जिलेबी|imarti jalebi|430|4|70|15|0|piece|60|VEGAN
gulab-jamun|Gulab jamun|गुलाब जामुन|गुलाब जाम|gulab jam|330|5|50|12|1|piece|50|LACTO

masala-dosa|Masala dosa|मसाला डोसा|मसाला डोसा|potato masala dosa|170|4|25|6|3|piece|180|VEGAN
rava-dosa|Rava dosa|रवा डोसा|रवा डोसा|semolina dosa|190|4|30|6|2|piece|150|VEGAN
mysore-masala-dosa|Mysore masala dosa|मैसूर मसाला डोसा|म्हैसूर मसाला डोसा|mysore dosa|200|5|28|7|3|piece|200|VEGAN
uttapam|Uttapam|उत्तपम|उत्तप्पा|uttappa|160|4|28|3|3|piece|150|VEGAN
medu-vada|Medu vada|मेदू वडा|मेदू वडा|urad vada~ulundu vadai|290|8|34|14|3|piece|50|VEGAN
pongal|Pongal|पोंगल|पोंगल|sakkarai pongal|145|4|23|4|2|katori|200|VEGAN_JAIN
ven-pongal|Ven pongal|वेन पोंगल|वेन पोंगल|khara pongal|160|4|24|5|2|katori|200|LACTO_JAIN
lemon-rice|Lemon rice|नींबू चावल|लिंबू भात|chitranna~elumichai sadam|170|3|27|5|1|plate|200|VEGAN
curd-rice|Curd rice|दही चावल|दही भात|thayir sadam|150|4|24|4|1|plate|220|LACTO
tamarind-rice|Tamarind rice|इमली चावल|चिंचेचा भात|puliyodarai~pulihora|180|4|30|5|2|plate|200|VEGAN_JAIN
coconut-rice|Coconut rice|नारियल चावल|नारळ भात|thengai sadam|200|4|28|8|3|plate|200|VEGAN
rasam|Rasam|रसम|सार|charu|35|1.5|6|0.5|1|katori|180|VEGAN_JAIN
avial|Avial|अवियल|अवियल|aviyal|110|3|12|6|4|katori|180|LACTO
appam|Appam|अप्पम|अप्पम|palappam|160|3|30|3|1|piece|70|VEGAN_JAIN
idiyappam|Idiyappam|इडियप्पम|इडियप्पम|string hoppers~nool puttu|150|2.5|34|0.5|1|piece|70|VEGAN_JAIN
puttu|Puttu|पुट्टू|पुट्टू|puttu kadala|160|3|31|3|2|piece|120|VEGAN_JAIN
pesarattu|Pesarattu|पेसरट्टू|पेसरट्टू|moong dosa|140|8|20|3|5|piece|120|VEGAN_JAIN
bisibelebath|Bisi bele bath|बिसी बेले भात|बिसी बेळे भात|bisibelabath~bisi bele bhath|140|4|24|3|3|plate|250|LACTO
rava-idli|Rava idli|रवा इडली|रवा इडली|suji idli|180|5|30|5|2|piece|60|LACTO
neer-dosa|Neer dosa|नीर डोसा|नीर डोसा|water dosa|120|2.5|25|1|1|piece|60|VEGAN_JAIN
chettinad-chicken|Chettinad chicken|चेट्टीनाड चिकन|चेट्टीनाड चिकन|chicken chettinad|200|18|5|12|1|katori|180|NONVEG
south-fish-fry|South Indian fish fry|फिश फ्राई|माशाचे फ्राय|meen varuval|220|22|5|12|0.5|piece|100|NONVEG
sambar-vada|Sambar vada|सांबार वडा|सांबार वडा|vada sambar|190|6|22|9|4|plate|150|VEGAN
tomato-rice|Tomato rice|टमाटर चावल|टोमॅटो भात|thakkali sadam|155|3|28|3|1|plate|200|VEGAN
banana-chips|Banana chips|केले के चिप्स|केळीचे वेफर्स|banana wafers|520|2|58|33|4|handful|30|VEGAN
appalam|Appalam|अप्पलम|अप्पळम|papad south|350|20|60|2|5|piece|10|VEGAN_JAIN
mysore-pak|Mysore pak|मैसूर पाक|म्हैसूर पाक|mysore pa|480|5|55|26|1|piece|35|LACTO
payasam|Payasam|पायसम|पायसम|kheer south~pal payasam|160|4|25|5|0.5|katori|150|LACTO
filter-coffee|Filter coffee|फिल्टर कॉफी|फिल्टर कॉफी|south indian coffee|35|1|5|1|0|glass|150|LACTO
rava-upma|Rava upma|रवा उपमा|रवा उपमा|suji upma|170|4|26|5|3|plate|200|VEGAN

veg-pulao|Vegetable pulao|वेज पुलाव|भाजी पुलाव|vegetable pilaf|150|4|25|4|2|plate|250|VEGAN
peas-pulao|Peas pulao|मटर पुलाव|मटार पुलाव|matar pulao|155|4|27|3|3|plate|250|VEGAN
egg-biryani|Egg biryani|अंडा बिरयानी|अंडा बिर्याणी|anda biryani|175|7|25|5|1|plate|300|EGG
chicken-fried-rice|Chicken fried rice|चिकन फ्राइड राइस|चिकन फ्राइड राईस|chicken rice|190|9|27|5|1|plate|250|NONVEG
paneer-biryani|Paneer biryani|पनीर बिरयानी|पनीर बिर्याणी|paneer rice|185|7|25|6|2|plate|300|LACTO
dal-dhokli|Dal dhokli|दाल ढोकली|डाळ ढोकळी|dal dhokli gujarati|140|5|22|3|3|katori|200|LACTO
kadhi-pakora|Kadhi pakora|कढ़ी पकौड़ा|कढी भजी|punjabi kadhi|170|5|20|7|2|katori|180|LACTO
onion-pakora|Onion pakora|प्याज पकौड़ा|कांदा भजी|pyaz pakora~onion fritter|300|6|35|14|4|plate|150|VEGAN
paneer-bhurji|Paneer bhurji|पनीर भुर्जी|पनीर भुर्जी|scrambled paneer|190|13|7|12|1|katori|150|LACTO
egg-curry|Egg curry|अंडा करी|अंडा करी|anda curry|160|10|7|10|2|katori|180|EGG
egg-bhurji|Egg bhurji|अंडा भुर्जी|अंडा भुर्जी|anda bhurji~scrambled egg|180|12|4|12|1|katori|150|EGG
tandoori-roti|Tandoori roti|तंदूरी रोटी|तंदुरी रोटी|clay oven roti|260|9|48|3|5|piece|60|VEGAN_JAIN
roomali-roti|Roomali roti|रूमाली रोटी|रुमाली पोळी|rumali roti|290|8|52|5|2|piece|45|VEGAN_JAIN
laccha-paratha|Laccha paratha|लच्छा पराठा|लच्छा पराठा|layered paratha|320|7|45|13|3|piece|100|VEGAN
akki-roti|Akki roti|अक्की रोटी|अक्की रोटी|rice flour roti|220|4|43|4|3|piece|90|VEGAN_JAIN
ragi-mudde|Ragi mudde|रागी मुद्दे|नाचणी मुड्डे|finger millet ball|160|4|34|1|4|piece|100|VEGAN_JAIN
litti-chokha|Litti chokha|लिट्टी चोखा|लिट्टी चोखा|bihari litti chokha|210|7|35|5|5|plate|220|VEGAN
litti|Litti|लिट्टी|लिट्टी|sattu litti|290|9|45|8|7|piece|90|VEGAN_JAIN
sattu-paratha|Sattu paratha|सत्तू पराठा|सत्तू पराठा|roasted gram paratha|280|11|42|7|8|piece|110|VEGAN_JAIN
thekua|Thekua|ठेकुआ|ठेकुआ|khajuria bihari|390|5|58|15|2|piece|40|VEGAN
kathi-roll|Kathi roll|काठी रोल|काठी रोल|kolkata kati roll|210|9|25|8|3|piece|180|EGG
veg-frankie|Veg frankie|वेज फ्रैंकी|वेज फ्रँकी|vegetable frankie~mumbai frankie|190|6|28|6|4|piece|180|VEGAN
egg-roll|Egg roll|एग रोल|अंडा रोल|anda roll|220|9|25|9|2|piece|180|EGG
paneer-roll|Paneer roll|पनीर रोल|पनीर रोल|paneer frankie|230|10|26|9|3|piece|180|LACTO
chicken-roll|Chicken roll|चिकन रोल|चिकन रोल|chicken frankie|230|13|24|9|2|piece|180|NONVEG
veg-sandwich|Vegetable sandwich|वेज सैंडविच|भाजी सँडविच|bombay sandwich|180|6|28|5|4|piece|160|LACTO
grilled-sandwich|Grilled sandwich|ग्रिल्ड सैंडविच|ग्रिल्ड सँडविच|toast sandwich|220|8|28|8|3|piece|180|LACTO
onion|Onion|प्याज|कांदा|pyaz~kanda|40|1.1|9.3|0.1|1.7|piece|80|VEGAN
lemon|Lemon|नींबू|लिंबू|nimbu~limbu|29|1.1|9.3|0.3|2.8|piece|50|VEGAN
bonda|Bonda|बोंडा|बोंडा|potato bonda|270|5|35|12|3|piece|70|VEGAN

rasmalai|Rasmalai|रसमलाई|रसमलाई|ras malai|180|7|25|6|0|piece|80|LACTO
kaju-katli|Kaju katli|काजू कतली|काजू कतली|kaju barfi|490|10|55|26|3|piece|20|VEGAN_JAIN
besan-ladoo|Besan ladoo|बेसन लड्डू|बेसन लाडू|gram flour ladoo|470|10|55|23|6|piece|35|LACTO
motichoor-ladoo|Motichoor ladoo|मोतीचूर लड्डू|मोतीचूर लाडू|motichur laddu|430|6|60|18|2|piece|40|LACTO
peda|Peda|पेड़ा|पेढा|doodh peda|330|9|48|11|0|piece|30|LACTO
ghevar|Ghevar|घेवर|घेवर|rajasthani ghevar|410|6|55|18|1|piece|60|LACTO
soan-papdi|Soan papdi|सोन पापड़ी|सोन पापडी|sohan papdi|470|6|65|21|1|piece|30|LACTO
coconut-barfi|Coconut barfi|नारियल बर्फी|नारळ बर्फी|nariyal barfi~coconut burfi|420|4|55|21|4|piece|30|LACTO
rice-kheer|Rice kheer|चावल की खीर|तांदळाची खीर|chawal kheer|150|4|25|4|0.5|katori|150|LACTO
rabri|Rabri|रबड़ी|रबडी|rabdi|220|7|28|9|0|katori|120|LACTO
malpua|Malpua|मालपुआ|मालपुआ|malpura|330|5|48|13|1|piece|70|LACTO
sandesh|Sandesh|संदेश|संदेश|bengali sandesh|250|10|38|6|0|piece|40|LACTO
rava-kesari|Rava kesari|रवा केसरी|रवा केसरी|kesari bath|280|4|45|9|1|katori|120|LACTO
gajar-halwa|Gajar halwa|गाजर हलवा|गाजर हलवा|carrot halwa|220|5|30|9|3|katori|150|LACTO
moong-dal-halwa|Moong dal halwa|मूंग दाल हलवा|मुग डाळ हलवा|mung dal halva|360|8|42|18|4|katori|120|LACTO
fried-modak|Fried modak|तळलेला मोदक|तळलेला मोदक|talniche modak|340|5|48|14|3|piece|55|LACTO
aamras|Aamras|आमरस|आमरस|mango pulp dessert|95|1|23|0.4|1.5|katori|150|VEGAN_JAIN
shrikhand|Shrikhand|श्रीखंड|श्रीखंड|amrakhand|220|6|35|6|0.3|katori|100|LACTO
basundi|Basundi|बासुंदी|बासुंदी|rabdi basundi|190|6|25|8|0|katori|150|LACTO
kulfi|Kulfi|कुल्फी|कुल्फी|malai kulfi|210|5|28|9|0|piece|70|LACTO
falooda|Falooda|फालूदा|फालूदा|faluda|160|3|32|3|1|glass|250|LACTO
rose-milk|Rose milk|गुलाब दूध|गुलाब दूध|rose sharbat milk|95|3|14|3|0|glass|250|LACTO
badam-milk|Badam milk|बादाम दूध|बदाम दूध|almond milk drink|120|5|14|5|1|glass|250|LACTO
masala-milk|Masala milk|मसाला दूध|मसाला दूध|spiced milk|110|4|15|4|0.5|glass|250|LACTO
nimbu-pani|Nimbu pani|नींबू पानी|लिंबू सरबत|lemonade india|35|0.2|9|0|0.2|glass|250|VEGAN_JAIN
jal-jeera|Jal jeera|जलजीरा|जलजिरा|jaljira|25|0.5|5|0.2|0.5|glass|250|VEGAN_JAIN
aam-panna|Aam panna|आम पन्ना|कैरी पन्हे|raw mango drink|50|0.3|13|0.1|0.5|glass|250|VEGAN_JAIN
sugarcane-juice|Sugarcane juice|गन्ने का रस|ऊसाचा रस|ganne ka juice|74|0.2|18|0|0|glass|250|VEGAN_JAIN
coconut-water|Coconut water|नारियल पानी|शहाळ्याचे पाणी|tender coconut water|19|0.7|4|0.2|1|glass|250|VEGAN_JAIN
kokum-sharbat|Kokum sharbat|कोकम शरबत|कोकम सरबत|kokum drink~kokum juice|45|0.2|11|0.1|1|glass|250|VEGAN_JAIN`;

const parsed = parse(DATA, {
  columns: true,
  delimiter: '|',
  skip_empty_lines: true,
  trim: true,
}) as Record<string, string>[];
if (parsed.length !== 150) {
  throw new Error(`Expected 150 food rows, found ${parsed.length}`);
}
const ROWS = parsed.map((row) => RowSchema.parse(row));
export const INDIAN_PLACEHOLDER_FOOD_COUNT = ROWS.length;

function dietTags(diet: Row['diet']) {
  const vegan = diet === 'VEGAN' || diet === 'VEGAN_JAIN';
  const jain = diet === 'VEGAN_JAIN' || diet === 'LACTO_JAIN';
  const vegetarian =
    diet === 'VEGAN' ||
    diet === 'VEGAN_JAIN' ||
    diet === 'LACTO' ||
    diet === 'LACTO_JAIN';
  return {
    isVegetarian: vegetarian,
    isVegan: vegan,
    isJain: jain,
    containsEgg: diet === 'EGG',
    containsMeat: diet === 'NONVEG',
  };
}

export async function seedIndianPlaceholderFoods(
  prisma: PrismaClient,
): Promise<void> {
  for (const row of ROWS) {
    const sourceRef = `indian-placeholder:${row.slug}`;
    const existing = await prisma.food.findUnique({
      where: { source_sourceRef: { source: 'CUSTOM', sourceRef } },
    });
    if (existing && existing.dataStatus !== 'ESTIMATED') continue;
    const tags = dietTags(row.diet);
    const food = await prisma.food.upsert({
      where: { source_sourceRef: { source: 'CUSTOM', sourceRef } },
      create: {
        nameEn: row.nameEn,
        nameHi: row.nameHi,
        nameMr: row.nameMr,
        aliases: row.aliases.split('~').filter(Boolean),
        source: 'CUSTOM',
        sourceRef,
        isVerified: false,
        isIndian: true,
        verificationNote: PLACEHOLDER_NUTRITION_NOTE,
        ...tags,
      },
      update: {
        nameEn: row.nameEn,
        nameHi: row.nameHi,
        nameMr: row.nameMr,
        aliases: row.aliases.split('~').filter(Boolean),
        isVerified: false,
        isIndian: true,
        verificationNote: PLACEHOLDER_NUTRITION_NOTE,
        ...tags,
      },
    });
    await prisma.foodNutrient.upsert({
      where: { foodId: food.id },
      create: {
        foodId: food.id,
        energyKcal: row.energyKcal,
        proteinG: row.proteinG,
        carbsG: row.carbsG,
        fatG: row.fatG,
        fiberG: row.fiberG,
      },
      update: {
        energyKcal: row.energyKcal,
        proteinG: row.proteinG,
        carbsG: row.carbsG,
        fatG: row.fatG,
        fiberG: row.fiberG,
      },
    });
    await prisma.servingUnit.upsert({
      where: { foodId_name: { foodId: food.id, name: row.unitName } },
      create: {
        foodId: food.id,
        name: row.unitName,
        gramsPerUnit: row.gramsPerUnit,
        isDefault: true,
      },
      update: { gramsPerUnit: row.gramsPerUnit, isDefault: true },
    });
    await prisma.servingUnit.upsert({
      where: { foodId_name: { foodId: food.id, name: 'g' } },
      create: {
        foodId: food.id,
        name: 'g',
        gramsPerUnit: 1,
        isDefault: row.unitName === 'g',
      },
      update: { gramsPerUnit: 1, isDefault: row.unitName === 'g' },
    });
  }
}
