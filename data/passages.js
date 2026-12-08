// Reading material for the study. The three test passages are expository texts
// of similar length (~320–330 words) and difficulty, each with three
// multiple-choice comprehension questions answered directly by the text.
// `answer` is the index of the correct option.

export const PRACTICE = {
  id: 'practice',
  title: 'Why Leaves Change Color',
  paragraphs: [
    'Every autumn, the leaves of many trees turn from green to brilliant shades of yellow, orange, and red. The change is not the leaves gaining new colors so much as revealing colors that were hidden all along. During spring and summer, leaves are packed with chlorophyll, the green pigment that plants use to capture sunlight and make food. There is so much chlorophyll that it masks the other pigments in the leaf.',
    'As days grow shorter and temperatures fall, trees prepare for winter by slowing down food production. Chlorophyll breaks down and is not replaced, and the green color fades. Yellow and orange pigments called carotenoids, which were present all summer, finally become visible.',
    'Red and purple colors come from a different group of pigments, called anthocyanins. Unlike carotenoids, these are produced in the autumn in many species, especially when days are sunny and nights are cool. That is why some years bring especially vivid displays.',
  ],
  questions: [],
};

export const PASSAGES = [
  {
    id: 'lighthouses',
    title: 'How Lighthouses Guide Ships',
    paragraphs: [
      'For thousands of years, sailors have relied on lights along the coast to find their way home. One of the most famous early examples was the Pharos of Alexandria in Egypt, a towering structure built more than two thousand years ago and counted among the Seven Wonders of the Ancient World. For centuries afterward, most coastal lights were simply open fires or candles, and their glow could not be seen from very far away.',
      'The great breakthrough came in the 1820s, when the French physicist Augustin-Jean Fresnel designed a new kind of lens. Instead of one thick, heavy piece of glass, his lens used rings of glass prisms arranged around a central lamp. The prisms bent and reflected light that would otherwise escape upward or downward, gathering it into a strong horizontal beam. A Fresnel lens could send light many kilometres out to sea while using far less glass than an ordinary lens of the same size.',
      'Seeing a light was only half the problem; sailors also needed to know which lighthouse they were looking at. To solve this, each lighthouse was given its own pattern of flashes, called its characteristic. One light might flash white every five seconds, while another nearby might show two red flashes in quick succession. By timing the flashes and checking a printed list, a navigator could identify the exact location.',
      'During the day, lighthouses are recognized by their daymarks: distinctive colors and patterns painted on the tower, such as black and white stripes or a red band. A tower that blends into the landscape is of little use to a ship approaching in daylight.',
      'For most of their history, lighthouses depended on keepers who lived on site, trimmed the wicks, wound the clockwork that turned the lens, and kept the glass spotless. Over the twentieth century, electric lamps and automatic controls gradually replaced these tasks, and today most lighthouses operate without anyone living there at all.',
    ],
    questions: [
      {
        q: 'What did Fresnel’s lens use instead of one thick piece of glass?',
        options: ['Polished metal mirrors', 'Rings of glass prisms', 'Colored glass filters', 'Several small candles'],
        answer: 1,
      },
      {
        q: 'What is a lighthouse’s “characteristic”?',
        options: ['Its height', 'The color of its tower', 'Its unique pattern of flashes', 'The name of its keeper'],
        answer: 2,
      },
      {
        q: 'How are lighthouses recognized during the day?',
        options: ['By their daymarks', 'By their foghorns', 'By radio signals', 'By flags on the roof'],
        answer: 0,
      },
    ],
  },
  {
    id: 'honeybees',
    title: 'The Honeybee Waggle Dance',
    paragraphs: [
      'When a honeybee discovers a rich patch of flowers, it faces a puzzle: how can it tell the rest of the colony where the food is? Bees cannot draw maps or point, yet they manage to share remarkably precise directions. The solution is a behavior known as the waggle dance.',
      'The Austrian scientist Karl von Frisch spent decades studying this behavior, and in 1973 he shared the Nobel Prize in Physiology or Medicine for his work on animal behavior. Through careful experiments with marked bees and feeding stations, he showed that the dance contains information about both the direction and the distance of a food source.',
      'The dance takes place on the vertical surface of the honeycomb, usually in the darkness of the hive. The forager runs forward in a straight line while waggling its abdomen from side to side, then circles back to its starting point and repeats the run. The angle of the straight run tells the other bees which way to fly. If the bee waggles straight up the comb, the food lies in the same direction as the sun. If it waggles at an angle to the right of vertical, the food lies at that same angle to the right of the sun.',
      'Distance is communicated by time. The longer the waggle portion of each run lasts, the farther away the flowers are. Nearby bees follow the dancer closely, sensing its movements and picking up the scent of the flowers it has visited. They then leave the hive and search in the indicated direction.',
      'For food that is very close to the hive, bees perform a simpler round dance, moving in small circles without a long straight run. This tells nestmates that food is nearby without giving a precise direction, so they search the area close to the hive.',
      'Because the sun moves across the sky during the day, dancing bees adjust the angle of their runs over time, allowing the directions to remain accurate.',
    ],
    questions: [
      {
        q: 'Who received a Nobel Prize for studying the waggle dance?',
        options: ['Charles Darwin', 'Karl von Frisch', 'Gregor Mendel', 'Jane Goodall'],
        answer: 1,
      },
      {
        q: 'What tells other bees how far away the food is?',
        options: ['The color of the dancer', 'How long the waggle run lasts', 'How loudly the bee buzzes', 'How many bees are watching'],
        answer: 1,
      },
      {
        q: 'What does a round dance indicate?',
        options: ['The food is very close to the hive', 'The hive is in danger', 'The queen has left the hive', 'The food is very far away'],
        answer: 0,
      },
    ],
  },
  {
    id: 'bicycle',
    title: 'The Story of the Bicycle',
    paragraphs: [
      'The bicycle seems like a simple machine, but it took several decades of experiments to arrive at the design we know today. The story begins in 1817, when the German inventor Karl Drais introduced his running machine. It had two wheels in a line and a seat, but no pedals. Riders pushed themselves along with their feet, gliding between steps. The device was briefly fashionable, especially as a way to travel without a horse.',
      'In the 1860s, inventors in France attached pedals directly to the front wheel. These machines, often called velocipedes, could finally be ridden without touching the ground. However, they had wooden frames and iron-rimmed wheels, and riding them on cobblestone streets was so uncomfortable that they earned the nickname boneshakers.',
      'Because the pedals turned the front wheel directly, one turn of the pedals moved the bicycle forward by exactly one turn of the wheel. To go faster, designers made the front wheel larger and larger. The result, in the 1870s, was the high-wheeler, later known as the penny-farthing, with an enormous front wheel and a tiny rear one. It was fast, but the rider sat high above the ground, and a sudden stop could throw them forward over the handlebars.',
      'The solution was the safety bicycle. In 1885, the English inventor John Kemp Starley produced a design called the Rover, with two wheels of similar size and a chain that connected the pedals to the rear wheel. The chain and gears meant that the wheels no longer had to be huge to reach good speeds, and riders could easily put their feet on the ground.',
      'A few years later, in 1888, John Boyd Dunlop developed a practical air-filled tire, which made riding much smoother. With these improvements, cycling became popular with a much wider public, and the basic shape of the bicycle has changed surprisingly little since then. Today, bicycles are used around the world for everyday transport, exercise, and sport.',
    ],
    questions: [
      {
        q: 'What was missing from Karl Drais’s running machine?',
        options: ['A seat', 'Wheels', 'Pedals', 'A frame'],
        answer: 2,
      },
      {
        q: 'Why were early velocipedes called “boneshakers”?',
        options: ['They were very uncomfortable to ride', 'They were extremely fast', 'They rattled a bell', 'They were made of bone'],
        answer: 0,
      },
      {
        q: 'On the safety bicycle, what connected the pedals to the rear wheel?',
        options: ['A leather belt', 'A chain', 'A rope', 'A spring'],
        answer: 1,
      },
    ],
  },
];

export function wordCount(passage) {
  return passage.paragraphs.join(' ').split(/\s+/).filter(Boolean).length;
}
