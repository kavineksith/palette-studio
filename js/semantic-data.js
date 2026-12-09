/**
 * Semantic color dictionary for the Smart Suggest engine.
 *
 * One line per concept:  name | aliases (comma list) | hues | sat | light | temp | harmonies | dark [| flags]
 *   hues      "a-b,c-d" in degrees (a>b wraps through 0°, e.g. 345-20) or "*" for "any hue"
 *   sat/light "lo-hi" for the PRIMARY color (HSL %, light-mode values) or "-" for no preference
 *   temp      w = warm, c = cool, n = neutral, - = no preference
 *   harmonies a analogous · c complementary · s split-complementary · t triadic · q tetradic · m monochrome
 *   dark      1 = prefers a dark UI, 0 = prefers a light UI, - = no preference
 *   flags     optional: aa, aaa, cvd (imply accessibility constraints)
 */
const SECTIONS = {
  industry: `
fintech|finance,banking,bank,payments,payment,investment,trading,wallet,insurance|205-232,248-262|50-78|30-46|c|s,a|-
crypto|blockchain,web3,nft,defi|255-290,170-190|60-90|40-60|c|s,t|1
saas|software,b2b,dashboard,productivity,startup|225-260|55-80|40-55|c|s,a|-
technology|tech,infotech,digital,developer,devtools,engineering,coding|215-250|50-80|38-55|c|a,s|-
ai|artificial intelligence,machine learning,ml,robotics,futuristic ai|245-285,175-195|55-85|42-62|c|s,t|1
healthcare|health,medical,medicine,hospital,clinic,doctor,pharmacy,dental,telehealth|170-205|35-65|32-46|c|a,c|0
wellness|spa,yoga,meditation,mindfulness,therapy,self care|150-185,270-290|25-50|40-60|c|a,m|0
mental health|counseling,psychology,anxiety,depression,support group|170-200,260-280|25-50|45-62|c|a,m|0
fitness|gym,workout,athletic,training,running,crossfit|5-30,95-130|70-95|42-55|w|c,t|-
nutrition|diet,supplements,vitamins,protein,health food,keto|85-140,15-30|50-80|38-52|n|a,c|0
education|school,learning,university,course,elearning,tutoring,academy,students|205-235,30-45|50-75|36-50|n|c,a|0
kids|children,child,toys,toy,preschool,nursery,baby|35-60,170-200,320-345|65-95|50-65|w|t,q|0
ecommerce|e-commerce,shop,shopping,store,retail,marketplace,checkout|345-20,215-235|60-90|42-55|w|c,t|0
fashion|clothing,apparel,boutique,style brand,couture,runway|330-360,260-290|20-60|15-40|n|m,c|-
sneakers|footwear,shoes,kicks,trainers|0-20,215-235,45-55|70-100|40-55|w|t,c|-
jewelry|jeweler,diamond,gems,gemstone,watch,watches,accessories|40-50,260-290|30-65|30-45|w|m,c|1
beauty|cosmetics,makeup,skincare,salon,hair|325-355,15-30|35-70|55-75|w|a,s|0
barber|barbershop,grooming,shave,mens salon|0-10,215-235,30-40|35-70|25-40|n|m,c|1
tattoo|ink,piercing,body art|0-10,270-290|40-90|25-40|n|m,t|1
food|restaurant,cafe,dining,kitchen,cooking,recipe,bistro,eatery|10-40|65-90|38-52|w|a,c|0
bakery|pastry,bread,croissant,patisserie,donut,doughnut|20-40,335-350|40-70|50-68|w|a,s|0
fast food|pizza,burger,takeaway,street food,fries,diner|0-12,40-52|80-100|42-52|w|c,a|0
sushi|seafood,fish,ramen,asian cuisine,japanese food,izakaya|345-360,200-215|45-80|30-45|w|c,m|1
coffee|espresso,latte,roastery,barista|20-35|35-60|22-38|w|a,m|-
beverage|drinks,juice,tea,smoothie,brewery,beer,cocktail|20-45,280-300|55-85|30-50|w|a,s|-
wine|vineyard,winery,sommelier,merlot,cabernet|340-355,40-50|45-70|22-34|w|a,m|1
whiskey|bourbon,scotch,spirits,distillery,cigar,lounge|25-40|45-70|22-36|w|a,m|1
organic|eco food,farm,farmer,farm to table,grocery,vegan,vegetarian,plant based|85-140|40-65|32-48|n|a,c|0
travel|tourism,vacation,airline,trip,adventure travel,booking|190-215,15-30|60-85|40-55|c|c,s|0
hospitality|hotel,hotels,hotel luxury,resort,lodging,concierge|35-50,200-225|35-65|25-45|w|a,c|-
real estate|property,realty,housing,home,homes,architecture,interior,realtor|195-215,25-45|35-65|30-45|n|c,a|0
furniture|decor,home decor,interior design,sofa,carpentry,woodwork|20-40,170-190|30-60|30-48|w|a,m|0
construction|builder,tools,hardware,manufacturing,factory,engineering firm|25-50,205-220|60-90|40-52|w|c,m|-
legal|law,lawyer,attorney,law firm,justice,compliance,notary|215-240,35-48|25-55|22-38|c|m,a|-
accounting|tax,bookkeeping,payroll,cpa,audit,invoice|205-230,130-150|35-60|28-42|c|m,a|0
government|public sector,civic,municipal,nonprofit,ngo,charity,foundation|210-235,350-10|40-65|30-45|c|a,c|0
consulting|advisory,management,consultancy,strategy,firm,business|210-235|30-60|28-42|c|m,a|0
media|news,magazine,publishing,blog,journalism,podcast,editorial|0-15,215-235|45-80|30-48|n|c,m|-
newsletter|email,substack,mailing list|20-40,215-235|35-65|28-45|n|m,a|0
books|library,reading,bookstore,literature,writing,poetry,novel|20-40,350-10|30-60|25-40|w|a,m|-
entertainment|movies,film,cinema,streaming,tv,theater,theatre|340-360,265-290|60-90|35-55|w|t,s|1
music|concert,festival,band,dj,audio,record label,nightlife,club|270-310,320-345|70-95|42-60|w|t,s|1
gaming|games,esports,gamer,video games,arcade,rpg,twitch|265-295,150-175,320-340|75-100|45-62|c|t,s|1
casino|poker,gambling,lottery,betting,jackpot,slots|345-10,135-150,45-52|65-95|30-48|w|c,t|1
art|artist,gallery,museum,portfolio,design studio,agency|290-340,15-40|45-85|40-60|n|t,s|-
photography|photographer,photo studio,camera|215-240,25-40|10-45|25-45|n|m,c|1
marketing|advertising,seo,branding,social media,influencer,campaign|255-290,5-25|65-90|45-60|w|t,s|-
social|chat,messaging,friends,sharing,social app|205-235,300-330|60-85|45-60|c|c,s|0
dating|singles,matchmaking,relationship,couples,romance|335-360,270-290|55-85|45-62|w|a,s|0
events|wedding,party,celebration,conference,meetup,ticketing|320-350,40-52|35-80|50-70|w|a,s|0
automotive|car,cars,auto,motor,racing,vehicle,dealership,ev,electric vehicle|0-10,215-235|55-85|32-48|n|c,m|1
aviation|aerospace,airplane,aircraft,drone,pilot,flight|205-225,0-10|45-75|28-45|c|m,c|-
logistics|shipping,delivery,transport,freight,supply chain,courier,cargo|25-45,210-230|60-85|40-55|n|c,a|-
energy|power,solar,utilities,renewable,oil,gas,battery|45-60,85-130,205-215|70-95|42-58|w|c,t|-
environment|sustainability,sustainable,eco,ecology,climate,green tech,recycling,conservation,cleantech|100-160|40-70|30-48|n|a,c|0
agriculture|agri,agritech,crops,harvest,gardening,landscaping|75-130,35-50|40-70|32-48|n|a|0
pets|pet,dog,cat,veterinary,vet,animal,animals|20-45,170-200|55-85|45-60|w|c,t|0
sports|team,league,stadium,athlete,football,soccer,basketball|0-20,215-240|75-100|38-52|w|c,t|-
outdoor|hiking,camping,trail,climbing,nature adventure|95-150,20-35|35-65|28-45|n|a,c|-
telecom|network,mobile,5g,internet,isp,wireless,connectivity|195-225,310-330|60-90|42-58|c|c,s|-
cybersecurity|security,privacy,vpn,infosec,cyber,hacker,firewall|140-160,200-220|60-95|35-55|c|m,s|1
biotech|pharma,pharmaceutical,biotechnology,genetics,dna,life sciences|170-200,255-275|40-70|35-50|c|c,a|0
hr|recruiting,jobs,careers,hiring,staffing,talent,community|190-215,10-30|50-75|40-55|c|c,a|0
cleaning|laundry,housekeeping,hygiene,sanitizer|185-205|45-75|45-60|c|a,m|0
weather|forecast,meteorology,rain,storm,temperature|195-225,40-50|45-75|40-58|c|a,c|-
cannabis|hemp,cbd,herbal,dispensary,marijuana|95-140|35-65|30-45|n|a,m|1
spiritual|church,faith,religion,mindful spiritual,temple|265-285,40-50|30-55|30-50|n|a,m|-
senior care|elder care,nursing home,assisted living,retirement,caregiver|170-200,25-40|30-55|42-58|c|a,m|0
film production|filmmaker,videography,production studio,director|0-10,215-235|20-60|20-38|n|m,c|1
wildlife|safari,national park,nature reserve,zoo,savanna|30-50,90-125|45-75|32-48|w|a,c|0
cycling|bicycle,biking,bike,scooter,mobility|90-140,200-220|55-85|38-52|n|c,a|0
stationery|notebook,paper,pen,journal,planner,diary|215-240,20-35|30-60|30-48|n|a,m|0
matcha|chai,kombucha,tea house,herbal tea|85-120|35-65|35-50|n|a|0
humor|comedy,standup,jokes,satire,memes|40-60,310-340|70-95|50-62|w|t,q|0
virtual reality|vr,augmented reality,metaverse,hologram,xr|260-300,175-195|70-95|48-62|c|c,t|1
space exploration|rocket,nasa,astronaut,satellite,mars|10-25,215-235|50-85|35-50|n|c,m|1
`,
  mood: `
calm|peaceful,serene,tranquil,relaxing,relaxed,soothing,quiet,gentle|170-230|25-50|45-65|c|a,m|-
energetic|energy high,dynamic,active,lively,spirited|0-45|75-100|45-58|w|c,t|-
bold|strong,powerful,confident,daring,striking,loud,impactful|345-30,255-285|75-100|40-55|w|c,t|-
playful|fun,funny,cheerful,whimsical,joyful,quirky,cheeky|30-60,310-340,170-190|70-95|52-68|w|t,q|0
professional|corporate look,serious business,formal,reliable,business like|205-235|30-60|25-40|c|m,a|0
trustworthy|trust,safe,secure,dependable,credible,honest,stable|205-230|45-70|30-45|c|a,m|0
friendly|approachable,welcoming,warm friendly,kindly,helpful,inviting,cozy friendly|15-45,170-190|55-80|48-62|w|a,c|0
elegant|refined,graceful,classy,tasteful,polished|260-290,40-50,340-360|20-50|22-40|n|m,a|-
luxurious|luxury,premium,high end,upscale,exclusive,opulent,prestige,lavish|40-52,265-285|35-70|22-42|w|m,c|1
modern|contemporary,fresh modern,sleek,trendy,clean modern|220-260|55-80|40-58|c|a,s|-
minimal|minimalist,simple,clean,uncluttered,pure,understated|210-240|5-25|35-50|n|m|0
vibrant|colorful,vivid,saturated,rich colors,lively colors,popping,rainbow|*|80-100|45-60|-|t,q|-
muted|subdued,desaturated,dusty,faded,toned down,greyed|*|15-40|40-60|-|a,m|-
pastel|soft colors,macaron,light pastel,sweet pastel|*|40-70|75-90|-|a,t|0
dark|night,midnight,dark mode,darkmode,noir,moody dark|*|40-80|55-72|-|a,s|1
light|bright light,airy,daylight,light mode,lightmode|*|35-70|38-52|-|a,c|0
bright|sunny,sunshine,luminous,radiant,glowing,cheery|35-60,170-200|75-100|50-62|w|c,t|0
warm|toasty,autumn warmth,inviting warm|0-45|55-85|40-55|w|a|-
cool|icy,fresh cool,crisp,frosty,chilly,cold|180-250|45-80|40-58|c|a|-
cozy|snug,comfy,homey,homely,hygge,comfortable,rustic cozy|15-40|35-65|30-48|w|a,m|-
fresh|crisp fresh,clean fresh,zesty,breezy,revitalizing|90-190|50-80|42-56|c|a,c|0
natural|earthy,organic look,botanical,earth tones,eco friendly,raw|70-130,25-40|30-55|30-45|n|a|0
romantic|love,passion,valentine,intimate,dreamy romantic,sensual|335-360,0-10|45-80|40-60|w|a,s|-
mysterious|mystery,enigmatic,magic,magical,occult,secret,gothic|265-295,180-200|40-80|28-45|c|a,s|1
futuristic|sci fi,scifi,neon future,space,tomorrow,cyberpunk|180-200,280-320|80-100|50-65|c|t,s|1
retro|vintage,throwback,classic retro,70s,80s,90s,old school|15-50,170-190|50-80|40-55|w|t,s|0
nostalgic|memories,heritage,old fashioned,antique,sepia|25-45|30-60|35-52|w|a,m|-
sophisticated|urbane,cultured,distinguished,chic|250-285|25-55|25-42|n|m,s|-
serious|grave,solemn,stern,severe,authoritative,authority|210-230|20-50|20-35|c|m|-
youthful|young,teen,gen z,genz,fresh young,student life|280-330,160-190|70-100|50-65|w|t,q|-
mature|adult,seniors,senior,elderly,aging,older audience,accessible seniors|205-225,25-40|40-65|28-42|n|a,c|0
energizing|stimulating,invigorating,motivating,motivational,pumped|10-40|80-100|48-58|w|c|-
innovative|innovation,creative tech,inventive,breakthrough,cutting edge,disruptive,visionary|235-275|65-90|42-58|c|s,t|-
optimistic|hopeful,positive,upbeat,happy,happiness,joy|40-60,180-200|70-95|50-62|w|c,t|0
melancholy|moody,rainy,somber,gloomy|215-250|15-40|30-48|c|m,a|1
edgy|punk,grunge,rock,urban,street,streetwear,rebel|340-360,60-70|70-95|35-50|n|t,s|1
authentic|honest authentic,genuine,transparent,real,sincere|20-40,150-170|35-60|35-50|n|a|0
dreamy|ethereal,fantasy,surreal,fairytale,fairy tale,magical dream|265-310,180-200|35-70|55-72|c|a,s|0
rustic|farmhouse,country,barn,woodsy,cabin,lodge|20-40,90-120|30-55|28-42|w|a,m|0
metallic|chrome,shiny,glossy,foil,steel metallic|205-225,40-50|5-30|45-65|n|m|1
regal|royal,king,queen,crown,majestic,imperial|265-285,40-50|40-70|25-42|w|c,m|1
chill|lofi,lo fi,laid back,casual,easygoing,mellow|240-280,15-40|25-55|40-58|c|a|-
clinical|sterile,antiseptic,hygienic,lab clean|180-215|20-50|45-62|c|m,a|0
quiet luxury|stealth wealth,understated luxury,subtle luxury|30-50,200-220|10-30|28-42|n|m|-
pop art|pop,comic,comics,cartoon,bubbly,graphic pop|340-360,50-60,200-220|80-100|45-58|w|t,q|0
patriotic|national,flag,independence,america,usa,veterans|0-10,215-235|65-90|30-45|n|c,t|0
tactical|army,camouflage,camo,combat,defense,survival,military|70-100,30-45|25-50|22-38|n|a,m|1
wholesome|innocent,tender,heartwarming,gentle joy|20-50,150-180|40-70|52-68|w|a|0
spicy|chili,fiery,peppery,hot sauce,piquant|0-20|75-100|38-50|w|a,c|-
glam|glamour,glamorous,sparkle,glitter,sequin,red carpet|320-350,40-50|50-90|45-60|w|s,c|1
fierce|fearless,aggressive,intense,ferocious,brave|0-15,255-275|80-100|32-46|w|c|1
reassuring|comforting,soothing support,lullaby,tender care|185-215,330-350|30-55|52-68|c|a|0
hipster|indie,alternative,underground,subculture,craft vibe|20-45,170-190|35-65|35-50|n|a,t|-
`,
  style: `
material|google,material design,flat,flat design|*|60-90|40-55|-|c,t|0
glassmorphism|glass,frosted,translucent,blurred glass|200-280|40-70|55-70|c|a,s|-
neumorphism|soft ui,neumorphic,soft shadows|210-235|10-30|60-75|n|m|0
brutalist|brutalism,raw web,anti design,harsh|*|90-100|45-55|-|t|0
swiss|international style,grid,helvetica,bauhaus,modernist|0-10,215-235|80-100|40-50|n|c,t|0
scandinavian|nordic,scandi,hygge minimal,danish|195-215,20-35|10-30|45-65|n|m,a|0
japanese|japan,zen,wabi sabi,kyoto,tokyo,sakura,kawaii|345-360,190-210|20-50|35-55|n|a,m|0
mediterranean|greek,italy,italian,tuscan,santorini,spanish|195-215,25-45|50-80|40-55|w|c,a|0
tropical|jungle,hawaii,island,beach,caribbean,exotic|95-170,10-30,320-340|65-95|40-55|w|t,s|0
art deco|gatsby,1920s,deco,roaring twenties|40-50,170-190|45-75|28-42|w|m,c|1
vaporwave|synthwave,outrun,aesthetic 80s,neon retro|280-330,175-195|65-95|50-65|c|c,t|1
neon|fluorescent,glow,glowing neon,electrifying|290-330,160-190|90-100|50-60|c|c,t|1
monochrome|mono,single color,one color,tonal,black and white,grayscale|*|0-40|30-60|-|m|-
corporate|enterprise look,office,formal business,boardroom|210-230|25-55|25-40|c|m,a|0
handcrafted|artisan,craft,handmade,diy,workshop,pottery|20-40|35-60|32-48|w|a,m|0
industrial|steel,concrete,urban industrial,loft|205-220,25-35|10-35|30-45|n|m|1
bohemian|boho,hippie,free spirit|10-40,290-320,160-180|45-75|35-55|w|t,a|0
city|urban skyline,metropolis,downtown,skyscraper,new york,nyc|215-240,35-48|10-45|25-45|c|m,s|1
memphis|memphis design,80s geometric,geometric pop|340-360,170-190,50-60|75-100|50-62|w|q,t|0
cottagecore|cottage,fairycore,whimsical countryside,grandma chic|85-120,340-355|25-55|50-68|w|a,s|0
dark academia|academia,library vibe,tweed,scholarly,gothic academia|20-35,350-10|25-55|20-35|w|a,m|1
y2k|2000s,cyber y2k,millennium,bubble gum y2k|290-330,180-200|60-95|55-70|c|c,t|0
maximalist|maximalism,eclectic,busy,layered,ornate|*|70-100|40-58|-|q,t|-
`,
  nature: `
ocean|sea,marine,nautical,sailing,water,aqua,beach waves,coastal,harbor,lake,river|185-225|50-85|35-55|c|a,c|0
underwater|reef,diving,aquarium,submarine,scuba,coral reef|180-205|55-85|35-52|c|a,c|1
forest|woods,woodland,pine,evergreen,jungle forest,wilderness,moss|105-160|30-60|22-40|n|a,m|-
desert|sand,dune,canyon,arid,sahara,terracotta,adobe,southwest|15-40|40-70|40-60|w|a,c|0
sunset|sunrise,dusk,dawn,golden hour,twilight|0-45,270-300|65-95|45-62|w|a,s|-
mountain|alpine,peak,summit,highlands,snow,glacier,himalaya|200-225|25-55|35-55|c|a,m|0
sky|clouds,cloud,heaven,airy sky,horizon,atmosphere|195-215|50-85|50-65|c|a|0
garden|flowers,floral,flower,blossom,botanical garden,petals,spring garden|300-350,85-125|45-75|45-62|w|s,a|0
lavender|lilac,lavender field,wisteria,orchid|260-285|35-65|55-72|c|a,m|0
meadow|sunflower,field,prairie,countryside,pasture|55-110|50-80|45-60|w|a,c|0
autumn|fall,harvest season,pumpkin,maple,foliage|10-40|55-85|35-50|w|a|-
winter|snowy,frost,icy winter,december,christmas winter,arctic,frozen|195-230|15-45|55-75|c|a,m|0
spring|bloom,easter,fresh spring,april|85-140,320-350|50-80|55-70|w|a,t|0
summer|sunny summer,july,vacation summer,beach summer,hot|35-60,180-200|75-100|50-62|w|c,t|0
night sky|stars,galaxy,cosmos,universe,astronomy,planets,space night,nebula|235-285|50-85|25-45|c|a,s|1
volcano|lava,fire,flame,ember,molten,inferno,blaze|0-25|80-100|38-50|w|a|1
earth|soil,clay,mud,mineral,stone,pebble,geology|20-40|20-50|30-45|w|a,m|-
sweets|candy,dessert,ice cream,cupcake,sugar,bubblegum,confectionery|320-350,170-190|55-85|60-75|w|t,q|0
rainforest|amazon,canopy,tropical forest|125-165,10-25|50-80|28-42|n|a,t|0
aurora|northern lights,polar lights,borealis|150-190,270-300|60-90|45-60|c|a,s|1
orchard|apple,fruit,fruits,citrus,berries,harvest fruit|0-15,70-100,25-40|55-85|42-55|w|t,a|0
`,
  color: `
red|crimson,scarlet,ruby,cherry,vermilion,burgundy,maroon|350-10|65-90|35-50|w|a,c|-
orange|tangerine,apricot,coral,peach|15-35|75-95|42-55|w|a,c|-
yellow|lemon,mustard,golden yellow,banana,canary|48-60|75-100|45-55|w|a,c|-
gold|golden,honey,brass,champagne|40-50|50-80|38-52|w|m,a|-
green|emerald,lime,leaf,olive,kelly|100-150|40-75|32-48|n|a,c|-
mint|spearmint,peppermint,seafoam,sea foam,mint green|150-170|35-65|55-72|c|a|0
teal|turquoise,peacock,aquamarine|172-188|50-85|32-48|c|a,c|-
blue|azure,cobalt,sapphire,royal blue,cerulean,denim|210-235|55-85|32-50|c|a,c|-
navy|midnight blue,deep blue,admiral,dark blue|215-230|45-75|18-32|c|m,a|1
indigo|ultramarine,iris|238-255|50-80|30-48|c|a,s|-
purple|violet,plum,amethyst,grape,royal purple|265-295|40-75|30-48|c|a,s|-
pink|blush,salmon,flamingo,hot pink,fuchsia,magenta,rose|325-350|50-90|50-68|w|a,s|0
brown|chocolate,chestnut,mocha,caramel,cocoa,walnut,tan|20-35|30-60|22-38|w|a,m|-
beige|cream,ivory,linen,oatmeal,nude,taupe,sand beige,champagne beige|30-45|15-35|65-80|w|m,a|0
gray|grey,slate,graphite,charcoal,silver,ash|205-225|5-20|35-50|n|m|-
black|jet,onyx,ebony,obsidian|240-260|10-40|10-20|n|m|1
white|snow white,pearl,porcelain,alabaster|210-240|3-15|90-97|n|m|0
cyan|electric cyan,ice blue,sky cyan|180-195|60-95|42-58|c|a,c|-
chartreuse|neon green,lime green,acid green|75-95|70-100|45-58|w|a,c|-
copper|bronze,rust,rusty,penny|15-30|50-75|35-48|w|a,m|-
khaki|army green,moss green,sage|65-100|20-45|40-58|n|a,m|0
`,
  audience: `
feminine|women,womens,female,ladies,girl,girls,mom,mothers|320-355,270-290|35-75|50-68|w|a,s|0
masculine|men,mens,male,guys,boys,dad,father,rugged|205-225,15-30|30-65|25-40|c|m,a|-
family|families,parents,household,home life|20-45,175-195|50-75|48-62|w|a,c|0
urgent|alert,emergency,warning,sale,clearance,discount,promo,deal,deals,flash sale|0-15|80-100|42-52|w|c|-
success|growth,wealth,prosperity,money,profit,winning,achievement|125-155,40-50|45-75|32-46|n|a,c|-
creative|imagination,inspiration,inspiring,ideas,imaginative,artsy,expressive|270-330,35-55|60-90|45-62|w|t,s|-
caring|healing,compassion,empathy,support,nurturing,gentle care|160-190,340-355|30-60|50-68|c|a|0
focused|focus,concentration,study,deep work,clarity,clear,calm focus|215-240|20-50|30-48|c|m,a|-
speed|fast,quick,rapid,turbo,instant,performance,swift,velocity|0-15,195-215|75-100|42-55|w|c|-
analytical|data,analytics,metrics,science,research,lab,laboratory,precision,scientific,statistics|200-230,170-185|40-70|36-52|c|a,c|-
adventure|explore,exploration,explorer,discovery,journey,wanderlust,wild,expedition|15-40,95-150|55-85|38-52|w|c,t|-
balance|harmony,harmonious,unity,equilibrium,symmetry|150-190|25-50|45-62|c|a,m|0
classic|timeless,traditional,heritage brand,established,legacy,old money,vintage classic|215-235,350-360,40-50|30-55|22-38|n|m,a|-
festive|christmas,xmas,holiday season,celebratory,new year,holidays|0-10,120-140|70-95|32-45|w|c|-
halloween|spooky,horror,scary,creepy,witch,trick or treat|20-35,270-285|80-100|35-50|w|c|1
carnival|fiesta,mardi gras,holi,diwali,celebration colors|0-60,290-330|80-100|48-60|w|t,q|-
eid|ramadan,islamic,arabesque|140-170,40-50|35-65|25-40|n|a,m|1
gift|present,birthday,anniversary,surprise,giftcard|330-360,40-55|55-85|50-65|w|a,s|0
protection|guard,shield,helmet,safeguard,secure guard|205-225,35-48|45-75|28-42|c|m,a|-
local|neighborhood,small business,shop local,main street|15-40,190-210|40-70|40-55|w|a,c|0
global|international,worldwide,world,multinational|195-225|45-70|35-50|c|a,c|0
viral|trending,hype,buzz,tiktok,meme culture|300-340,170-190|75-100|50-62|c|c,t|1
`,
  constraint: `
accessible|a11y,accessibility,high contrast,low vision,legible,readable,wcag,inclusive,disability|-|-|-|-|-|-|aa,cvd
colorblind|color blind,colour blind,cvd,deuteranopia,protanopia,tritanopia,color vision|-|-|-|-|-|-|cvd
aaa|wcag aaa,level aaa,enhanced contrast|-|-|-|-|-|-|aaa
aa|wcag aa,level aa|-|-|-|-|-|-|aa
`
};

const SCHEME = { a: 'analogous', c: 'complementary', s: 'split', t: 'triadic', q: 'tetradic', m: 'monochrome' };
const TEMP = { w: 1, c: -1, n: 0 };
export const KIND_WEIGHT = { color: 1.2, industry: 1.0, mood: 1.0, style: 0.9, nature: 0.9, audience: 0.85, constraint: 1.0 };

function parseRanges(s, line) {
  if (s === '-' || s === '*') return null;
  return s.split(',').map(part => {
    const [a, b] = part.split('-').map(Number);
    if (!Number.isFinite(a) || !Number.isFinite(b)) throw new Error(`Bad range "${part}" in: ${line}`);
    return [a, b];
  });
}

function parseLine(kind, line) {
  const f = line.split('|');
  if (f.length < 8 || f.length > 9) throw new Error(`Expected 8–9 fields, got ${f.length}: ${line}`);
  const [name, aliases, hues, sat, light, temp, schemes, dark, flags] = f.map(x => x.trim());
  const one = s => { const r = parseRanges(s, line); if (r && r.length !== 1) throw new Error(`Expected a single range: ${line}`); return r && r[0]; };
  const entry = {
    id: name.replace(/\s+/g, '-'),
    name,
    kind,
    terms: [name, ...aliases.split(',').map(x => x.trim()).filter(Boolean)],
    hues: parseRanges(hues, line),
    sat: one(sat),
    light: one(light),
    temp: temp === '-' ? null : TEMP[temp],
    schemes: schemes === '-' ? [] : schemes.split(',').map(c => SCHEME[c.trim()]),
    dark: dark === '-' ? null : Number(dark),
    flags: flags ? flags.split(',').map(x => x.trim()).filter(Boolean) : []
  };
  entry.constraintOnly = kind === 'constraint';
  return entry;
}

export const ENTRIES = Object.entries(SECTIONS).flatMap(([kind, block]) =>
  block.split('\n').map(l => l.trim()).filter(Boolean).map(l => parseLine(kind, l)));
