const wiki = (page) => `https://en.wikipedia.org/wiki/${page}`;

/**
 * q: the question, which names the unit. a: the answer, always a whole number.
 * unit: shown behind every number, metric. Left out for years, which are
 * written without gaps. fact: shown with the answer. src: where the number was
 * checked. Only numbers that do not change any more, or hardly ever.
 */
export const questions = [
  // ---- buildings
  { q: 'How many rivets hold the Eiffel Tower together?', a: 2_500_000, unit: 'rivets', fact: 'They join 18 038 iron parts.', src: 'https://www.toureiffel.paris/en/the-monument/key-figures' },
  { q: 'How many rooms does Schönbrunn Palace in Vienna have?', a: 1441, unit: 'rooms', fact: 'It was the summer residence of the Habsburgs.', src: wiki('Sch%C3%B6nbrunn_Palace') },
  { q: 'How tall is the Burj Khalifa in Dubai, in metres, without its antenna?', a: 828, unit: 'm', fact: 'It has 163 floors, if the technical ones at the top are counted.', src: wiki('Burj_Khalifa') },
  { q: 'How long is the main span of the Golden Gate Bridge between its two towers, in metres?', a: 1280, unit: 'm', fact: 'The whole bridge is 2 737 metres long.', src: wiki('Golden_Gate_Bridge') },
  { q: 'How long is the Gotthard Base Tunnel through the Alps, in kilometres?', a: 57, unit: 'km', fact: 'Trains have been running through it since 2016.', src: wiki('Gotthard_Base_Tunnel') },
  { q: 'How many kilometres of the Channel Tunnel lie under the sea?', a: 38, unit: 'km', fact: 'The whole tunnel is just over 50 kilometres long.', src: wiki('Channel_Tunnel') },
  { q: 'How many years passed between the start of Cologne Cathedral and its completion?', a: 632, unit: 'years', fact: 'It was started in 1248 and finished in 1880, with a break of almost 300 years.', src: wiki('Cologne_Cathedral') },
  { q: 'How many steps lead up the spire of Ulm Minster?', a: 768, unit: 'steps', fact: 'The spire is about 162 metres tall.', src: wiki('Ulm_Minster') },
  { q: 'How tall is the Statue of Liberty from her feet to the torch, in metres, without the pedestal?', a: 46, unit: 'm', fact: 'She came to America by ship, packed in 214 crates.', src: wiki('Statue_of_Liberty') },
  { q: 'How many glass panes does the large pyramid of the Louvre have?', a: 673, unit: 'panes', fact: '603 are diamond-shaped and 70 are triangles.', src: wiki('Louvre_Pyramid') },
  { q: 'How many steps lead up to the belfry of Big Ben in London?', a: 334, unit: 'steps', fact: 'The great bell up there weighs 13.7 tonnes.', src: wiki('Big_Ben') },
  { q: 'How tall is the statue of Christ in Rio de Janeiro, in metres, without its pedestal?', a: 30, unit: 'm', fact: 'The arms are 28 metres wide, almost as much as the statue is tall.', src: wiki('Christ_the_Redeemer_(statue)') },
  { q: 'How long is the Great Wall of China with all its branches, in kilometres?', a: 21_196, unit: 'km', fact: 'A survey published in 2012 added up all sections from all dynasties.', src: wiki('Great_Wall_of_China') },
  { q: 'How tall was the Great Pyramid of Giza when it was new, in metres?', a: 147, unit: 'm', fact: 'It is thought to consist of about 2.3 million blocks.', src: wiki('Great_Pyramid_of_Giza') },
  { q: 'How tall are the heads of the presidents on Mount Rushmore, in metres?', a: 18, unit: 'm', fact: 'About 400 people worked on them from 1927 to 1941.', src: wiki('Mount_Rushmore') },
  { q: 'How long was the Berlin Wall around West Berlin, in kilometres?', a: 155, unit: 'km', fact: 'It had 302 watchtowers.', src: wiki('Berlin_Wall') },

  // ---- the Earth
  { q: 'How high is Triglav, the highest mountain in Slovenia, in metres?', a: 2864, unit: 'm', fact: 'The exact result of the 2016 survey was 2 863.65 metres.', src: wiki('Triglav') },
  { q: 'How high is Kilimanjaro, in metres above sea level?', a: 5895, unit: 'm', fact: 'It rises about 4 900 metres above the land around it.', src: wiki('Mount_Kilimanjaro') },
  { q: 'How high is Mount Everest, in metres?', a: 8849, unit: 'm', fact: 'China and Nepal agreed on 8 848.86 metres in 2020. In 1856 the British had announced 8 840.', src: wiki('Mount_Everest') },
  { q: 'How deep is Lake Baikal, the deepest lake in the world, in metres?', a: 1642, unit: 'm', fact: 'It holds more than a fifth of the fresh water on the surface of the Earth.', src: wiki('Lake_Baikal') },
  { q: 'How deep is Loch Ness, in metres?', a: 230, unit: 'm', fact: 'The world has been looking for a monster in there since 1933.', src: wiki('Loch_Ness') },
  { q: 'How high is Angel Falls in Venezuela, the highest waterfall in the world, in metres?', a: 979, unit: 'm', fact: 'For 807 metres of that, the water falls freely.', src: wiki('Angel_Falls') },
  { q: 'How far does Uluru in Australia rise above the plain, in metres?', a: 348, unit: 'm', fact: 'Walking once around it takes you 9.4 kilometres.', src: wiki('Uluru') },
  { q: 'How many countries does the Danube flow through or along?', a: 10, unit: 'countries', fact: 'Four capitals lie on it: Vienna, Bratislava, Budapest and Belgrade.', src: wiki('Danube') },
  { q: 'How large is Liechtenstein, in square kilometres?', a: 160, unit: 'km²', fact: 'New York City is almost five times as large.', src: wiki('Liechtenstein') },
  { q: 'How long is the Suez Canal, in kilometres?', a: 193, unit: 'km', fact: 'It was opened in November 1869.', src: wiki('Suez_Canal') },
  { q: 'How long is the railway line from Moscow to Vladivostok, in kilometres?', a: 9289, unit: 'km', fact: 'The train crosses eight time zones.', src: wiki('Trans-Siberian_Railway') },
  { q: 'How far is it once around the Earth along the equator, in kilometres?', a: 40_075, unit: 'km', fact: 'Around the Sun, the Earth covers that distance in about 22 minutes.', src: wiki('Earth') },

  // ---- space
  { q: 'What is the diameter of the Moon, in kilometres?', a: 3475, unit: 'km', fact: 'That is a little more than a quarter of the diameter of the Earth.', src: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html' },
  { q: 'How far away is the Moon on average, in kilometres?', a: 384_400, unit: 'km', fact: 'Its light needs 1.3 seconds to reach us.', src: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html' },
  { q: 'How many seconds does light need from the Sun to the Earth?', a: 499, unit: 'seconds', fact: 'That is 8 minutes and 19 seconds.', src: wiki('Sun') },
  { q: 'How many Earths would fit side by side across the Sun?', a: 109, unit: 'Earths', fact: 'The Sun is about 1.39 million kilometres wide.', src: wiki('Sun') },
  { q: 'How many Earth days does a year on Mars last?', a: 687, unit: 'days', fact: 'A day there is only about 40 minutes longer than ours.', src: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/marsfact.html' },
  { q: 'How hot is it on the surface of Venus on average, in degrees Celsius?', a: 464, unit: '°C', fact: 'That is hot enough to melt lead.', src: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/venusfact.html' },
  { q: 'How many Earth days does Venus need to turn once around itself?', a: 243, unit: 'days', fact: 'It needs only 225 days to go around the Sun, so it turns more slowly than it orbits.', src: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/venusfact.html' },
  { q: 'How many years does Neptune need for one trip around the Sun?', a: 165, unit: 'years', fact: 'It was discovered in 1846 and completed its first trip since then in 2011.', src: wiki('Neptune') },
  { q: 'What is the diameter of Pluto, in kilometres?', a: 2377, unit: 'km', fact: 'It is smaller than our Moon.', src: wiki('Pluto') },
  { q: 'How many people walked on the Moon during the Apollo programme?', a: 12, unit: 'people', fact: 'They did so on six flights between 1969 and 1972.', src: wiki('Apollo_program') },
  { q: 'How many kilograms of Moon rock and soil did the Apollo flights bring back?', a: 382, unit: 'kg', fact: 'The first landing, Apollo 11, brought back about 22 of them.', src: wiki('Apollo_program') },
  { q: 'How heavy was Sputnik 1, the first satellite, in kilograms?', a: 84, unit: 'kg', fact: 'It was a ball of 58 centimetres that circled the Earth every 96 minutes.', src: wiki('Sputnik_1') },
  { q: 'From what height did Felix Baumgartner jump towards the Earth in 2012, in metres?', a: 38_969, unit: 'm', fact: 'He reached 1 358 km/h and fell for 4 minutes and 19 seconds before his parachute opened.', src: wiki('Red_Bull_Stratos') },

  // ---- nature
  { q: 'How fast does light travel, in kilometres per second?', a: 299_792, unit: 'km/s', fact: 'Exactly 299 792 458 metres per second. The metre itself is defined by it.', src: wiki('Speed_of_light') },
  { q: 'How fast does sound travel through air at 20 degrees, in metres per second?', a: 343, unit: 'm/s', fact: 'If thunder follows three seconds after the lightning, the storm is about one kilometre away.', src: wiki('Speed_of_sound') },
  { q: 'At what temperature does gold melt, in degrees Celsius?', a: 1064, unit: '°C', fact: 'A litre of gold weighs more than 19 kilograms.', src: wiki('Gold') },
  { q: 'At what temperature does tungsten melt, the metal of old light bulbs, in degrees Celsius?', a: 3422, unit: '°C', fact: 'No other metal stays solid for longer.', src: wiki('Tungsten') },
  { q: 'How many bones does an adult person have?', a: 206, unit: 'bones', fact: 'A baby starts with around 270. Some of them grow together.', src: wiki('Human_skeleton') },
  { q: 'A bar-tailed godwit flew from Alaska to Tasmania in 2022 without a break. How many kilometres is that?', a: 13_560, unit: 'km', fact: 'The young bird was in the air for 11 days and 1 hour.', src: wiki('Bar-tailed_godwit') },
  { q: 'In 1994 researchers measured a record dive by an emperor penguin. How deep did it go, in metres?', a: 564, unit: 'm', fact: 'The penguin was under water for almost 22 minutes.', src: wiki('Emperor_penguin') },

  // ---- travel and machines
  { q: 'How long was the Titanic, in metres?', a: 269, unit: 'm', fact: 'One of its four funnels was a dummy.', src: wiki('Titanic') },
  { q: 'How many lifeboats did the Titanic carry?', a: 20, unit: 'lifeboats', fact: 'Only 18 of them could be launched properly.', src: wiki('Titanic') },
  { q: 'How long was the airship Hindenburg, in metres?', a: 245, unit: 'm', fact: 'It was only 24 metres shorter than the Titanic.', src: wiki('Hindenburg-class_airship') },
  { q: 'How many Concordes were built, with all prototypes?', a: 20, unit: 'aircraft', fact: 'The fastest one flew from New York to London in 2 hours and 53 minutes.', src: wiki('Concorde') },
  { q: 'What was the top speed of Concorde, in km/h?', a: 2179, unit: 'km/h', fact: 'That is about twice the speed of sound.', src: wiki('Concorde') },
  { q: 'What speed record did the SR-71 Blackbird set in 1976, in km/h?', a: 3530, unit: 'km/h', fact: 'At that speed, one trip around the equator would take less than 12 hours.', src: wiki('Lockheed_SR-71_Blackbird') },
  { q: 'How many seconds did the first powered flight of the Wright brothers last in 1903?', a: 12, unit: 'seconds', fact: 'Orville Wright got 37 metres far.', src: wiki('Wright_Flyer') },
  { q: 'How many metres are there in a nautical mile?', a: 1852, unit: 'm', fact: 'This is the exact definition of the international nautical mile.', src: wiki('Nautical_mile') },
  { q: 'In which year did the first line of the London Underground open?', a: 1863, fact: 'It was the first underground railway in the world.', src: wiki('London_Underground') },
  { q: 'In which year did Carl Benz receive the patent for his motor car?', a: 1886, fact: 'The car had three wheels and less than one horsepower.', src: wiki('Benz_Patent-Motorwagen') },

  // ---- technology
  { q: 'How many tonnes did ENIAC weigh, one of the first electronic computers?', a: 27, unit: 'tonnes', fact: 'It had 18 000 vacuum tubes and managed 5 000 additions per second.', src: wiki('ENIAC') },
  { q: 'What did the first commercial handheld mobile phone cost in 1984, in US dollars?', a: 3995, unit: 'dollars', fact: 'It was the Motorola DynaTAC 8000X. Charging it took about 10 hours.', src: wiki('Motorola_DynaTAC') },
  { q: 'In which year was the first text message sent to a mobile phone?', a: 1992, fact: 'It said "Merry Christmas" and was sent on 3 December.', src: wiki('SMS') },
  { q: 'How many emoji were in the set that the Japanese company NTT DoCoMo brought out in 1999?', a: 176, unit: 'emoji', fact: 'Shigetaka Kurita designed them, each in a single colour.', src: wiki('Emoji') },

  // ---- culture and history
  { q: 'How tall is the Mona Lisa, in centimetres?', a: 77, unit: 'cm', fact: 'She is only 53 centimetres wide.', src: wiki('Mona_Lisa') },
  { q: 'How many sonnets by Shakespeare were in the collection of 1609?', a: 154, unit: 'sonnets', fact: 'A long poem, "A Lover\'s Complaint", came after them.', src: wiki('Shakespeare%27s_sonnets') },
  { q: 'How many works were numbered in the first Köchel catalogue of Mozart\'s music?', a: 626, unit: 'works', fact: 'The last number is the Requiem, from the year of his death.', src: wiki('K%C3%B6chel_catalogue') },
  { q: 'How many black keys does a normal piano have?', a: 36, unit: 'keys', fact: 'With 52 white ones that makes 88 keys.', src: wiki('Piano') },
  { q: 'How many years did the Hundred Years\' War last?', a: 116, unit: 'years', fact: 'England and France fought it from 1337 to 1453, with long breaks.', src: wiki('Hundred_Years%27_War') },
  { q: 'How many years was Elizabeth II queen, counting full years?', a: 70, unit: 'years', fact: 'To be exact, 70 years and 214 days. She was 25 when it began.', src: wiki('Elizabeth_II') },
  { q: 'In which year were the first Nobel Prizes awarded?', a: 1901, fact: 'The youngest winner so far, Malala Yousafzai, was 17 when she received hers in 2014.', src: wiki('Nobel_Prize') },
  { q: 'In which year did the first Oktoberfest take place in Munich?', a: 1810, fact: 'It celebrated the wedding of Crown Prince Ludwig and Princess Therese.', src: wiki('Oktoberfest') },

  // ---- sport and games
  { q: 'The longest tennis match in history was played at Wimbledon in 2010. How many minutes did it last?', a: 665, unit: 'minutes', fact: 'John Isner beat Nicolas Mahut after 11 hours and 5 minutes, spread over three days.', src: wiki('Isner%E2%80%93Mahut_match_at_the_2010_Wimbledon_Championships') },
  { q: 'How many goals did Just Fontaine score at the 1958 football World Cup?', a: 13, unit: 'goals', fact: 'He needed only six matches for them.', src: wiki('Just_Fontaine') },
  { q: 'How many people officially watched Uruguay beat Brazil in Rio de Janeiro at the 1950 World Cup?', a: 173_850, unit: 'people', fact: 'No other football match has had more paying spectators.', src: wiki('Uruguay_v_Brazil_(1950_FIFA_World_Cup)') },
  { q: 'How long was the first Tour de France in 1903, in kilometres?', a: 2428, unit: 'km', fact: 'It had only six stages. 60 riders started and 21 finished.', src: wiki('1903_Tour_de_France') },
  { q: 'How long is a marathon, in metres?', a: 42_195, unit: 'm', fact: 'The distance comes from the 1908 Olympic Games in London.', src: wiki('Marathon') },
  { q: 'What is the highest score you can finish with three darts in a normal game?', a: 170, unit: 'points', fact: 'Two triple twenties and the bullseye. Players call it the big fish.', src: wiki('Darts') },
  { q: 'What is the highest break in snooker without any fouls by the opponent?', a: 147, unit: 'points', fact: 'Ronnie O\'Sullivan did it in just over five minutes in 1997.', src: wiki('Maximum_break') },
  { q: 'In how many ways can six Lego bricks of eight studs be put together?', a: 915_103_765, unit: 'ways', fact: 'That is for bricks of 2 by 4 studs in the same colour.', src: wiki('Lego') },
  { q: 'What is the largest number of turns anyone ever needs to solve a Rubik\'s Cube, if every turn is perfect?', a: 20, unit: 'turns', fact: 'The cube has about 43 quintillion positions, and none of them needs more.', src: wiki('Rubik%27s_Cube') },
  { q: 'In how many ways can eight queens stand on a chessboard so that none attacks another?', a: 92, unit: 'ways', fact: 'Leaving out turned and mirrored ones, 12 remain.', src: wiki('Eight_queens_puzzle') },
  { q: 'How many squares does a Scrabble board have?', a: 225, unit: 'squares', fact: 'It is played with 100 tiles in English, two of them blank.', src: wiki('Scrabble') },
];
