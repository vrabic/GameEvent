// The categories, with words the bots know. The first three are in every round.
// anyWord: the letter may start any word, as with first and last names.

const list = (text) => text.split(',').map((word) => word.trim()).filter(Boolean);

const CITY = `Amsterdam, Athens, Antwerp, Ankara, Augsburg, Aachen, Barcelona, Berlin, Banja Luka, Bern, Bihać, Basel, Belgrade, Boston, Bremen, Bregenz, Brussels, Budapest, Bucharest,
Chicago, Čapljina, Cairo, Cazin, Chemnitz, Cape Town, Copenhagen, Dubrovnik, Dresden, Dublin, Dortmund, Düsseldorf, Doboj, Delhi, Edinburgh, Essen, Eisenstadt, Erfurt, Esslingen,
Frankfurt, Florence, Foča, Freiburg, Fulda, Graz, Goražde, Geneva, Gradačac, Göttingen, Glasgow, Hamburg, Helsinki, Havana, Hanover, Heidelberg, Heilbronn, Innsbruck, Istanbul, Ingolstadt,
Jakarta, Jajce, Jena, Jerusalem, Johannesburg, Köln, Klagenfurt, Kyiv, Karlsruhe, Kassel, Konjic, Krakow, Kiel, Linz, Ljubljana, Lisbon, London, Leipzig, Livno, Lyon, Lucerne, Leoben,
Mostar, Munich, Madrid, Maribor, Milan, Moscow, Mannheim, Manchester, Nuremberg, Neum, Naples, New York, Novi Sad, Nairobi, Oslo, Osijek, Oxford, Oldenburg, Odesa,
Prague, Paris, Prijedor, Porto, Potsdam, Passau, Rome, Rijeka, Riga, Rotterdam, Regensburg, Rostock, Reykjavik, Sarajevo, Stuttgart, Šibenik, Salzburg, Split, Skopje, Sofia, Stockholm, Seoul,
Tuzla, Trebinje, Tokyo, Travnik, Turin, Trieste, Toronto, Tallinn, Ulm, Utrecht, Uppsala, Užice, Vienna, Visoko, Venice, Valencia, Villach, Vilnius, Zenica, Zürich, Zagreb, Zadar, Zvornik`;

const RIVER = `Amazon, Aare, Adige, Amur, Bosna, Brahmaputra, Bug, Colorado, Congo, Columbia, Cetina, Danube, Drina, Drava, Don, Dnieper, Elbe, Ems, Enns, Ebro, Euphrates, Fulda, Fraser, Feistritz,
Ganges, Garonne, Gail, Havel, Hudson, Hase, Inn, Isar, Indus, Iller, Jordan, Jagst, Krka, Kupa, Kolubara, Kocher, Kamp, Loire, Lech, Lahn, Limpopo, Lena, Lašva, Main, Mur, Mekong, Mississippi, Moselle, Miljacka, Morava,
Nile, Neretva, Neckar, Niger, Naab, Oder, Orinoco, Ob, Ohio, Po, Paraná, Potomac, Pliva, Pegnitz, Rhine, Rhône, Ruhr, Raab, Rio Grande, Sava, Salzach, Sana, Seine, Spree, Saale, Thames, Tiber, Tisza, Tara, Tigris, Traun,
Una, Ural, Unstrut, Ussuri, Vrbas, Volga, Vltava, Vistula, Vardar, Zambezi, Zeta, Zschopau`;

const ROTATING = [
  ['animal', 'Animal', 'Alligator, Ant, Badger, Buffalo, Camel, Cheetah, Dolphin, Donkey, Eagle, Emu, Flamingo, Ferret, Gorilla, Goose, Hedgehog, Hamster, Iguana, Ibex, Jaguar, Jackal, Kangaroo, Koala, Llama, Lobster, Moose, Meerkat, Newt, Narwhal, Otter, Ostrich, Penguin, Panther, Raccoon, Rhino, Squirrel, Salmon, Toucan, Turtle, Uhu, Vulture, Viper, Zebra'],
  ['food', 'Food or drink', 'Apple strudel, Avocado, Burek, Banana, Ćevapi, Cheesecake, Doughnut, Dumplings, Espresso, Eggplant, Falafel, Fig, Goulash, Garlic, Hummus, Honey, Ice cream, Iced tea, Jam, Jelly, Ketchup, Kajmak, Lasagne, Lemonade, Muffin, Mango, Noodles, Nougat, Omelette, Onion, Pretzel, Pizza, Risotto, Radish, Schnitzel, Sarma, Tiramisu, Tomato, Udon, Vanilla pudding, Vinegar, Zucchini'],
  ['job', 'Job', 'Architect, Astronaut, Baker, Bus driver, Carpenter, Chef, Dentist, Designer, Electrician, Engineer, Firefighter, Florist, Gardener, Geologist, Hairdresser, Hotel manager, Illustrator, Interpreter, Judge, Journalist, Kindergarten teacher, Locksmith, Librarian, Mechanic, Magician, Nurse, Notary, Optician, Pilot, Plumber, Roofer, Reporter, Surgeon, Shepherd, Teacher, Tailor, Usher, Vet, Violinist, Zookeeper'],
  ['name', 'First name', 'Anna, Amir, Ben, Berta, Clara, Carlos, David, Džana, Emma, Emir, Felix, Fatima, Greta, Goran, Hannah, Haris, Ivan, Ines, Jakob, Jasmina, Katharina, Kenan, Lukas, Lejla, Maria, Milan, Nina, Nedim, Oskar, Olga, Paul, Petra, Robert, Renata, Sofia, Stefan, Tarik, Teresa, Ulrich, Una, Valentina, Viktor, Zlatan, Zoe'],
  ['star', 'Famous person', 'Albert Einstein, Beyoncé, Charlie Chaplin, David Bowie, Elvis Presley, Freddie Mercury, George Clooney, Harry Houdini, Isaac Newton, Julia Roberts, Kylie Minogue, Leonardo da Vinci, Marie Curie, Nikola Tesla, Oprah Winfrey, Pablo Picasso, Robert De Niro, Shakira, Taylor Swift, Usain Bolt, Vincent van Gogh, Zinedine Zidane', { hint: 'First or last name', anyWord: true }],
  ['film', 'Film or series', 'Avatar, Alien, Batman, Breaking Bad, Casablanca, Cinderella, Dune, Dirty Dancing, Frozen, Friends, Gladiator, Ghostbusters, Home Alone, Heidi, Inception, Ice Age, Jaws, Jurassic Park, King Kong, Kill Bill, Lost, Matrix, Mamma Mia, Narcos, Notting Hill, Ocean\'s Eleven, Psycho, Pretty Woman, Rocky, Ratatouille, Shrek, Star Wars, Titanic, Top Gun, Up, Vertigo, Zootopia'],
  ['band', 'Song or band', 'ABBA, Africa, Beatles, Billie Jean, Coldplay, Depeche Mode, Dancing Queen, Eagles, Eminem, Foo Fighters, Falco, Gorillaz, Genesis, Hey Jude, Imagine, Iron Maiden, Jolene, Kiss, Kraftwerk, Let It Be, Linkin Park, Metallica, Macarena, Nirvana, Oasis, One Love, Pink Floyd, Purple Rain, Queen, Rammstein, Roxanne, Scorpions, Stayin\' Alive, Toto, Thriller, U2, Umbrella, Volare, Zombie'],
  ['brand', 'Brand', 'Adidas, Audi, BMW, Bosch, Canon, Coca-Cola, Dell, Disney, Ferrari, Fanta, Google, Gucci, Haribo, Honda, Ikea, Intel, Jeep, Kodak, Kinder, Lego, Lindt, Milka, Mercedes, Nike, Nintendo, Opel, Oreo, Puma, Porsche, Rolex, Red Bull, Siemens, Samsung, Tesla, Toyota, Uniqlo, Volvo, Visa, Zara, Zalando'],
  ['office', 'Found in an office', 'Adapter, Armchair, Binder, Battery, Coffee machine, Calendar, Desk, Door, Eraser, Envelope, Folder, File, Glue, Headset, Highlighter, Ink, Invoice, Jug, Keyboard, Key, Lamp, Laptop, Mouse, Monitor, Notebook, Office chair, Paper clip, Printer, Ruler, Router, Stapler, Scissors, Telephone, Tape, USB stick, Vase, Whiteboard, Zip folder'],
  ['late', 'Excuse for being late', 'Alarm clock broke, Bus was late, Car did not start, Dog ate my keys, Elevator stuck, Flat tyre, Got lost, Hairdryer exploded, Icy roads, Jam on the motorway, Kids hid my shoes, Lost my keys, Missed the train, No parking space, Overslept, Police check, Rain, Snow, Traffic, Unicorn on the road, Very long shower, Zombie attack'],
  ['hobby', 'Sport or hobby', 'Archery, Aerobics, Basketball, Badminton, Chess, Cycling, Darts, Diving, Embroidery, Fencing, Fishing, Golf, Gardening, Hockey, Hiking, Ice skating, Jogging, Judo, Karate, Knitting, Long jump, Marathon, Minigolf, Netball, Origami, Orienteering, Painting, Polo, Rowing, Rugby, Skiing, Surfing, Tennis, Table football, Underwater rugby, Volleyball, Zumba'],
  ['plant', 'Plant or tree', 'Aloe vera, Azalea, Birch, Basil, Cactus, Chestnut, Daisy, Dandelion, Elm, Eucalyptus, Fern, Fir, Geranium, Ginkgo, Hazel, Hyacinth, Iris, Ivy, Jasmine, Juniper, Kiwi, Kohlrabi, Lavender, Lilac, Maple, Mint, Nettle, Narcissus, Oak, Orchid, Palm, Pine, Rose, Rosemary, Sunflower, Sage, Tulip, Thyme, Umbrella pine, Violet, Zinnia'],
  ['suitcase', 'In a holiday suitcase', 'Alarm clock, Bikini, Book, Camera, Charger, Dress, Dictionary, Earplugs, Flip-flops, First aid kit, Guidebook, Gloves, Hat, Hairbrush, Inflatable flamingo, Jeans, Jacket, Kindle, Lipstick, Map, Mosquito spray, Nail file, Novel, Oversized jumper, Passport, Pyjamas, Raincoat, Razor, Sunscreen, Socks, Towel, Toothbrush, Underwear, Umbrella, Vitamins, Vest, Zip bags'],
  ['kitchen', 'In the kitchen', 'Apron, Aluminium foil, Bowl, Blender, Cup, Corkscrew, Dishwasher, Drawer, Egg timer, Fork, Fridge, Grater, Glass, Hob, Herbs, Ice cubes, Juicer, Knife, Kettle, Ladle, Lid, Microwave, Mixer, Napkin, Nutcracker, Oven, Oven glove, Pan, Plate, Rolling pin, Rice cooker, Spoon, Sieve, Toaster, Teapot, Utensils, Vegetable peeler, Zester'],
  ['gift', 'Terrible present', 'Ashtray, Broken umbrella, Bathroom scales, Calculator, Dust, Empty box, Fly swatter, Garden gnome, Half a sandwich, Ironing board, Junk mail, Knee socks, Lump of coal, Mop, Nose hair trimmer, Old calendar, Parking ticket, Rusty nail, Soap, Toilet brush, Used toothbrush, Vacuum bags, Zebra-striped tie'],
  ['shout', 'Shouted at a computer', 'Again, Beep off, Come on, Do something, Enough, Faster, Give me my file back, Hurry up, I quit, Just work, Kaputt, Load already, Move, Not now, Oh no, Please, Really, Stop updating, Try harder, Useless box, Very funny, Zero percent, Seriously'],
  ['vehicle', 'Way to get around', 'Ambulance, Aeroplane, Bicycle, Bus, Canoe, Cable car, Dog sled, Donkey, Electric scooter, Elevator, Ferry, Fire engine, Glider, Gondola, Helicopter, Horse, Inline skates, Ice skates, Jet ski, Jeep, Kayak, Kick scooter, Limousine, Lorry, Motorbike, Moped, Night train, Narrowboat, Omnibus, Paraglider, Pony, Rocket, Rowing boat, Submarine, Skateboard, Tram, Taxi, Unicycle, Underground, Van, Vespa, Zeppelin'],
  ['smell', 'Something that smells', 'Aftershave, Barbecue, Bin, Cheese, Cow shed, Dirty socks, Diesel, Egg, Fish, Feet, Garlic, Gym bag, Herring, Incense, Jasmine, Kebab, Lavender, Lilies, Manure, Mould, New car, Nail polish, Old fridge, Onion, Perfume, Petrol, Rubbish, Rubber boots, Skunk, Sauerkraut, Trainers, Tuna, Unwashed gym kit, Vinegar, Vanilla, Zoo'],
];

const row = ([id, label, words, extra]) => ({ id, label, words: list(words), ...extra });

export const fixed = [row(['city', 'City', CITY]), { id: 'country', label: 'Country', words: [] }, row(['river', 'River', RIVER])];
export const rotating = ROTATING.map(row);

// The same thing in different spellings with the same first letter counts as one.
export const SAME = {
  city: `Munich Munchen Minhen;Rome Rom Roma Rim;Prague Prag Praha;Warsaw Warschau Warszawa;Moscow Moskau Moskva;Lisbon Lissabon Lisboa Lisabon;Geneva Genf Geneve;Florence Florenz Firenca Firenze;
    Venice Venedig Venezia Venecija;Milan Mailand Milano;Naples Neapel Napoli Napulj;Belgrade Belgrad Beograd;Brussels Brussel Bruxelles Brisel;Athens Athen Atina;Zurich Cirih;Nuremberg Nurnberg Nirnberg;
    Hanover Hannover;Turin Torino;Genoa Genua Genova;Lucerne Luzern;Bucharest Bukarest Bukurest;Krakow Krakau Krakov;Havana Havanna;Tokyo Tokio;Cairo Kairo;Copenhagen Kopenhagen;Kyiv Kiew Kijev;
    Dusseldorf Diseldorf;Trieste Triest Trst;Basel Bazel;Vilnius Wilna;Stockholm Stokholm;Antwerp Antwerpen;Jerusalem Jeruzalem;New York Njujork;London Londra;Paris Pariz;Barcelona Barselona;Berlin Berlino;Edinburgh Edinburg`,
  river: `Danube Donau Dunav Duna;Rhine Rhein Rajna;Sava Save Sawe;Drava Drau Drave;Moselle Mosel Mozel;Nile Nil;Thames Themse Temza;Elbe Elba;Tiber Tevere Tibar;Seine Sena;Amazon Amazonas Amazona;Mur Mura;
    Tisza Theiss Tisa;Ganges Gang;Euphrates Euphrat Eufrat;Rhone Rona;Vistula Visla;Dnieper Dnjepr Dnepr;Mississippi Misisipi;Volga Wolga;Loire Loara;Spree Spreja;Indus Ind;Adige Adiga;Isar Izar;Raab Raba;Zambezi Sambesi Zambezija;Brahmaputra Bramaputra;Main Majna`,
  animal: `Bear Bar;Elephant Elefant;Lion Lowe Lav;Fish Fisch;Fox Fuchs;Goose Gans Guska;Mouse Maus Mis;Tiger Tigar;Kangaroo Kanguru Kenguru;Penguin Pinguin Pingvin;Raven Rabe;
    Hippo Hippopotamus;Rhino Rhinoceros;Dolphin Delphin Delfin;Dromedary Dromedar;Bee Biene;Beaver Biber;Buffalo Buffel`,
  food: `Banana Banane;Pizza Pica;Tomato Tomate;Spaghetti Spageti;Salad Salat Salata;Beer Bier;Bread Brot;Milk Milch Mlijeko;Goulash Gulasch Gulas;Schnitzel Snicla;Honey Honig;Fish Fisch;Lemonade Limonade Limunada;
    Apple Apfel;Noodles Nudeln;Water Wasser;Wine Wein;Soup Suppe Supa;Pancake Palatschinken Palacinke;Kaffee Kafa Kahva;Tea Tee`,
  job: `Architect Architekt Arhitekt;Baker Backer;Gardener Gartner;Journalist Journalistin;Pilot Pilotin;Programmer Programmierer Programer;Electrician Elektriker Elektricar;Lehrer Lehrerin;
    Mechanic Mechaniker Mehanicar;Fisherman Fischer;Polizist Polizistin Policeman Policewoman Policajac Police officer;Doctor Doktor;Musician Musiker Muzicar;Vet Veterinar Veterinarian`,
};
