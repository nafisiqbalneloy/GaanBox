// What /example shows. Real songs, invented stories; the page says so.
const ago = days => Date.now() - days * 24 * 60 * 60 * 1000;
export const songs = [
  { id: 'e1', title: 'Coffee Houser Sei Addata', artist: 'Manna Dey', link: 'https://youtu.be/tGv7CUutzqU', color: 'holud', createdAt: ago(1), heard: false, kept: false,
    story: 'Seven of us, one tea stall, every evening for four years. We used to sing this as a joke.\n\nLast month I passed the stall alone. It isn’t a joke any more.' },
  { id: 'e2', title: 'Those Were the Days', artist: 'Mary Hopkin', link: 'https://youtu.be/28Lj4qt3lCc', color: 'lal', createdAt: ago(3), heard: false, kept: false,
    story: 'My mother hummed this while cooking and always said she didn’t know what it was. I found it twelve years later, in a taxi.' },
  { id: 'e3', title: 'Summer Wine', artist: 'Nancy Sinatra & Lee Hazlewood', link: 'https://youtu.be/8QxIxvWzZnQ', color: 'neel', createdAt: ago(4), heard: true, kept: true,
    story: 'It was on a cassette with no label. I was the only one in class who knew the words, and nobody ever asked.' },
  { id: 'e4', title: 'About You', artist: 'The 1975', link: 'https://youtu.be/sNJjT9yorqo', color: 'shobuj', createdAt: ago(6), heard: false, kept: false,
    story: 'One pair of earphones, two of us, the last bus home. You got off before it finished. I have never skipped it since.' },
  { id: 'e5', title: 'Ami Banglay Gaan Gai', artist: 'Pratul Mukhopadhyay', link: 'https://open.spotify.com/track/3hEfpBHxgieRLz4t3kLNEg', color: 'jaam', createdAt: ago(9), heard: true, kept: false,
    story: 'Last day of school. The whole class, out of tune. We have never all been in one place since.' },
  { id: 'e6', title: 'Milon Hobe Koto Dine', artist: 'Lalon', link: 'https://youtu.be/kvadzdVaTtg', color: 'holud', createdAt: ago(12), heard: true, kept: false,
    story: 'You know who this is about.' },
];
