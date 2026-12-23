/**
 * Things to draw: everyday English that colleagues with different first
 * languages know, and that can be shown without writing. Lower case, letters
 * and single spaces only.
 */
export const words = `
airport, alarm clock, anchor, ant, apple tree, apron, astronaut, avalanche, avocado,
backpack, balcony, balloon, banana peel, bandage, barbecue, bath tub, battery, beach towel, bear, beehive,
bicycle, binoculars, birthday cake, blanket, blender, boat, bookshelf, bottle opener, bow tie, bridge, broken heart,
broom, bubble bath, burger, bus stop, butterfly, button,
cable car, cactus, calculator, camel, campfire, candle, car wash, carrot, castle, caterpillar, ceiling fan,
chain, cheese, chef, cherry, chess, chimney, circus, clothes line, cloud, coat hanger, coffee machine, comb,
compass, conductor, cookie jar, corkscrew, cow, crab, crane, crossroads, crown, crutches, cucumber,
dentist, desert island, dice, dinosaur, diving board, doorbell, doughnut, dragon, drawer, dream, drum, duck,
eagle, ear ring, earthquake, eclipse, egg, elbow, electric car, elephant, elevator, email, empty fridge, escalator, eyebrow,
factory, fairy tale, feather, fence, ferry, fire engine, firefly, fireworks, fishing rod, flag, flashlight, flat tyre,
flute, fog, football, footprint, forklift, fork, fountain, fox, frog, frying pan, full moon,
garden gnome, ghost, giraffe, glasses, globe, glove, goal keeper, goat, goldfish, grapes, greenhouse, guitar,
hair dryer, hammer, hammock, handshake, hang glider, headphones, hedgehog, helicopter, helmet, hiccups, hiking boots,
honey, horse, hot air balloon, hot dog, hourglass, hurdles,
ice cream, ice skates, iceberg, igloo, iron, ivy,
jellyfish, jigsaw, juggler, jungle, kangaroo, kettle, key ring, kite, kiwi, knight, knot,
ladder, ladybird, lamp, lawn mower, leaf, lemon, letter box, library, light bulb, lighthouse, lightning, lion, lobster, lollipop, luggage,
magician, magnet, magnifying glass, map, marathon, mask, maze, melon, mermaid, microphone, microscope, milk, mirror,
monkey, moose, mosquito, moustache, mountain hut, mousetrap, mushroom, music stand,
necklace, needle, nest, night shift, noodles, nose, nurse,
octopus, office chair, onion, orchestra, ostrich, oven, owl,
paddle, paint brush, palm tree, pancake, panda, parachute, parking ticket, parrot, passport, peacock, pear, pedestrian crossing,
penguin, piano, picnic, pillow fight, pineapple, pirate, pizza, plumber, pocket, polar bear, popcorn, postcard, potato, power cut,
present, printer, propeller, pumpkin, puppet, puzzle, pyramid,
queue, rabbit, radio, rainbow, raincoat, razor, recycling, reindeer, rhino, robot, rocket, roller coaster, roof, rooster, rope, roundabout,
sailor, sandcastle, sandwich, saw, saxophone, scarecrow, scarf, scissors, scooter, sea horse, seagull, seat belt, shadow, shark, sheep,
shipwreck, shoelace, shopping trolley, shower, skeleton, ski lift, skateboard, sledge, sleeping bag, slippers, smoke, snail, snake, sneeze,
snow globe, snowman, soap, socks, solar panel, soup, spaghetti, spider web, spoon, squirrel, stairs, starfish, stethoscope, strawberry,
submarine, suitcase, sunburn, sunflower, sunglasses, surfboard, swan, sweater, swing, sword,
table tennis, taxi, tea bag, teapot, teddy bear, telescope, tent, thermometer, tiger, tightrope, toaster, toilet paper, tomato, tongue,
toothbrush, tornado, tractor, traffic jam, traffic light, trampoline, treasure chest, tree house, trophy, trumpet, tunnel, turtle,
ufo, umbrella, unicorn, vacuum cleaner, vampire, vending machine, video call, violin, volcano, vulture,
waiter, walrus, washing machine, watermelon, waterfall, wedding, weightlifter, whale, wheelbarrow, whistle, windmill, window, wine glass, witch, wizard, wolf, worm,
yawn, yoga, zebra, zipper
`.split(',').map((word) => word.trim()).filter(Boolean);
