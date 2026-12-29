// Sample data for the addon store mock: the real official addons, with store texts written for the mock.
// The finished store reads all of this from each repository's addons.json.
(function attachPolyKitStoreDemo(pkRoot) {
  'use strict';

  pkRoot.PolyKitStoreDemo = {
    "addons": [
      {
        "id": "kip-arcade",
        "name": "Kip's Break Arcade",
        "category": "Games",
        "tags": [
          "Breaks",
          "Pixel art",
          "Flashcards"
        ],
        "tagline": "Seven pixel games: five for your breaks, two that run on your cards.",
        "about": [
          "Finish a focus session and Kip picks a game for your break: drop planets into a jam jar, stack late library books, or catch records on the beat.",
          "Then there are the two that ask your own cards. Kiplings are small creatures whose eggs hatch when you know your answers, and Bounce Back is pinball in a city that lost its power.",
          "No streaks, no hunger, no guilt. A week away costs nothing."
        ],
        "logo": "../../assets/store-demo/kip-arcade/logo.png",
        "repo": "official",
        "by": "PolyKit",
        "repoName": "Kip's Break Arcade",
        "version": "2.1.0",
        "size": 19459806,
        "updated": "Dec 28",
        "news": [
          "Kiplings: raise small creatures by knowing your cards.",
          "Bounce Back: a pinball game built out of your decks.",
          "One of your Kiplings can live on Kip’s desk on Today."
        ],
        "versions": [
          "2.1.0",
          "2.0.0",
          "1.0.2",
          "1.0.1",
          "1.0.0"
        ],
        "polykit": "4.3.2",
        "facts": [
          {
            "id": "main",
            "title": "Works in the background",
            "detail": "It can reach your files and the internet, like PolyKit itself."
          },
          {
            "id": "window",
            "title": "Works in the PolyKit window",
            "detail": "It can see and change your notes, cards and tasks."
          }
        ],
        "shots": [
          {
            "src": "../../assets/store-demo/kip-arcade/1.webp",
            "caption": "Kiplings: your cards warm their eggs"
          },
          {
            "src": "../../assets/store-demo/kip-arcade/2.webp",
            "caption": "Planet Jam: from little Pluto to the Sun"
          },
          {
            "src": "../../assets/store-demo/kip-arcade/3.webp",
            "caption": "Lo-Fi Beat Tapper: catch records on the beat"
          },
          {
            "src": "../../assets/store-demo/kip-arcade/4.webp",
            "caption": "Study games ask your own decks"
          }
        ]
      },
      {
        "id": "canvas",
        "name": "Canvas LMS",
        "category": "Courses",
        "tags": [
          "Courses",
          "Deadlines",
          "Offline files",
          "AI tools"
        ],
        "tagline": "Canvas the way you know it, with your notes and cards beside it.",
        "about": [
          "Course cards, modules, files and grades, laid out the way Canvas does it, so there is nothing new to learn.",
          "Type a score you hope for and see what it does to your grade. Files open right in PolyKit, and deadlines land on Today."
        ],
        "logo": "../../assets/store-demo/canvas/logo.png",
        "repo": "official",
        "by": "PolyKit",
        "repoName": "PolyKit Canvas",
        "version": "1.2.1",
        "size": 608317,
        "updated": "Dec 28",
        "news": [
          "Quiz options that are only a picture keep their place, so the right answer stays right.",
          "Words in brackets that are not blanks stay part of the question.",
          "New Quizzes show blanks as blanks."
        ],
        "versions": [
          "1.2.1",
          "1.2.0",
          "1.1.2",
          "1.1.1",
          "1.1.0"
        ],
        "polykit": "4.2.0",
        "facts": [
          {
            "id": "main",
            "title": "Works in the background",
            "detail": "It can reach your files and the internet, like PolyKit itself."
          },
          {
            "id": "window",
            "title": "Works in the PolyKit window",
            "detail": "It can see and change your notes, cards and tasks."
          },
          {
            "id": "mcp",
            "title": "Adds tools for AI assistants",
            "detail": "The assistants you connect to PolyKit can use them."
          },
          {
            "id": "shortcuts",
            "title": "Adds keyboard shortcuts",
            "detail": "Open Canvas, Canvas: Dashboard, Canvas: To Do, Canvas: Grades, Canvas: Inbox, Canvas: previous tab and 1 more"
          },
          {
            "id": "alerts",
            "title": "Can send alerts",
            "detail": "Canvas assignments, Canvas quizzes, Canvas announcements. Each has a switch in Settings."
          }
        ],
        "shots": [
          {
            "src": "../../assets/store-demo/canvas/1.webp",
            "caption": "Your courses, and what is coming up"
          },
          {
            "src": "../../assets/store-demo/canvas/2.webp",
            "caption": "Modules, with what you have finished"
          },
          {
            "src": "../../assets/store-demo/canvas/3.webp",
            "caption": "Try a score and see your grade move"
          }
        ]
      },
      {
        "id": "moodle",
        "name": "Moodle",
        "category": "Courses",
        "tags": [
          "Courses",
          "Deadlines",
          "Offline files",
          "AI tools"
        ],
        "tagline": "Your Moodle courses, deadlines and grades, inside PolyKit.",
        "about": [
          "Sign in to your university’s Moodle once, and your courses, assignments, quizzes, grades and announcements live next to your notes.",
          "Deadlines show up on Today and in the Calendar by themselves. Keep a course offline to read its files on the bus, and turn a quiz you have finished into a Study Hub deck."
        ],
        "logo": "../../assets/store-demo/moodle/logo.png",
        "repo": "official",
        "by": "PolyKit",
        "repoName": "PolyKit Moodle",
        "version": "1.2.1",
        "size": 219406,
        "updated": "Dec 28",
        "news": [
          "Quiz questions brought into Study Hub keep the right answer, also when it holds a comma or the word “or”.",
          "Partly correct answers no longer count as correct.",
          "Negative numbers and decimal commas are read as they are."
        ],
        "versions": [
          "1.2.1",
          "1.2.0",
          "1.1.2",
          "1.1.1",
          "1.1.0"
        ],
        "polykit": "4.2.0",
        "facts": [
          {
            "id": "main",
            "title": "Works in the background",
            "detail": "It can reach your files and the internet, like PolyKit itself."
          },
          {
            "id": "window",
            "title": "Works in the PolyKit window",
            "detail": "It can see and change your notes, cards and tasks."
          },
          {
            "id": "mcp",
            "title": "Adds tools for AI assistants",
            "detail": "The assistants you connect to PolyKit can use them."
          },
          {
            "id": "shortcuts",
            "title": "Adds keyboard shortcuts",
            "detail": "Open Moodle Hub, Moodle Hub: Courses, Moodle Hub: Assignments, Moodle Hub: Quizzes, Moodle Hub: Grades, Moodle Hub: Announcements and 5 more"
          },
          {
            "id": "alerts",
            "title": "Can send alerts",
            "detail": "Moodle assignments, Moodle quizzes. Each has a switch in Settings."
          }
        ],
        "shots": [
          {
            "src": "../../assets/store-demo/moodle/1.webp",
            "caption": "Every course, with its files ready to read"
          },
          {
            "src": "../../assets/store-demo/moodle/2.webp",
            "caption": "Hand in work without opening a browser"
          },
          {
            "src": "../../assets/store-demo/moodle/3.webp",
            "caption": "Quizzes, and when they close"
          },
          {
            "src": "../../assets/store-demo/moodle/4.webp",
            "caption": "Deadlines arrive on Today by themselves"
          }
        ]
      },
      {
        "id": "aurora",
        "name": "Aurora",
        "category": "Themes",
        "tags": [
          "Dark",
          "Light",
          "Animated"
        ],
        "tagline": "The northern lights drift behind frosted glass.",
        "about": [
          "A slow, quiet sky behind your day: green and violet at night, pale and pink at first light. Hold it still in Settings if you like it calm."
        ],
        "logo": "../../assets/store-demo/aurora/logo.png",
        "repo": "official",
        "by": "PolyKit",
        "repoName": "Theme packs",
        "version": "1.0.1",
        "size": 44566,
        "updated": "Dec 20",
        "news": [
          "The sky dims in Help, Notebooks and Decks, so text stays easy to read."
        ],
        "versions": [
          "1.0.1",
          "1.0.0"
        ],
        "polykit": "3.1.0",
        "facts": [
          {
            "id": "window",
            "title": "Works in the PolyKit window",
            "detail": "It can see and change your notes, cards and tasks."
          },
          {
            "id": "kip",
            "title": "Changes how Kip looks",
            "detail": ""
          }
        ],
        "shots": [
          {
            "src": "../../assets/store-demo/aurora/1.webp",
            "caption": "Aurora, for the evening"
          },
          {
            "src": "../../assets/store-demo/aurora/2.webp",
            "caption": "Aurora Dawn, for the morning"
          },
          {
            "src": "../../assets/store-demo/aurora/3.webp",
            "caption": "The Study Hub at first light"
          }
        ]
      },
      {
        "id": "linen-sage",
        "name": "Linen & Sage",
        "category": "Themes",
        "tags": [
          "Light",
          "Dark",
          "Calm"
        ],
        "tagline": "Stitched linen by day, dark green wool by night.",
        "about": [
          "Undyed flax, sage book cloth and embroidered leaves, with stitched hems around every card. The night side is dark green wool."
        ],
        "logo": "../../assets/store-demo/linen-sage/logo.png",
        "repo": "official",
        "by": "PolyKit",
        "repoName": "Theme packs",
        "version": "2.0.0",
        "size": 526114,
        "updated": "Dec 23",
        "news": [
          "A whole new look, made of cloth."
        ],
        "versions": [
          "2.0.0",
          "1.0.0"
        ],
        "polykit": "3.1.0",
        "facts": [
          {
            "id": "window",
            "title": "Works in the PolyKit window",
            "detail": "It can see and change your notes, cards and tasks."
          },
          {
            "id": "kip",
            "title": "Changes how Kip looks",
            "detail": ""
          }
        ],
        "shots": [
          {
            "src": "../../assets/store-demo/linen-sage/1.webp",
            "caption": "Linen, by day"
          },
          {
            "src": "../../assets/store-demo/linen-sage/2.webp",
            "caption": "Moss, by night"
          },
          {
            "src": "../../assets/store-demo/linen-sage/3.webp",
            "caption": "The Study Hub in linen"
          }
        ]
      },
      {
        "id": "duo-ish",
        "name": "Duo-ish",
        "category": "Themes",
        "tags": [
          "Light",
          "Dark",
          "Playful"
        ],
        "tagline": "Bright green, round letters and buttons that go click.",
        "about": [
          "Thick outlines, bold letters and chunky buttons that press down. For days when studying should feel like a game."
        ],
        "logo": "../../assets/store-demo/duo-ish/logo.png",
        "repo": "official",
        "by": "PolyKit",
        "repoName": "Theme packs",
        "version": "1.1.0",
        "size": 95765,
        "updated": "Dec 23",
        "news": [
          "The calendar, Study Hub, tasks, Settings and Help all wear the new look."
        ],
        "versions": [
          "1.1.0",
          "1.0.0"
        ],
        "polykit": "3.1.0",
        "facts": [
          {
            "id": "window",
            "title": "Works in the PolyKit window",
            "detail": "It can see and change your notes, cards and tasks."
          },
          {
            "id": "kip",
            "title": "Changes how Kip looks",
            "detail": ""
          }
        ],
        "shots": [
          {
            "src": "../../assets/store-demo/duo-ish/1.webp",
            "caption": "Duo-ish by day"
          },
          {
            "src": "../../assets/store-demo/duo-ish/2.webp",
            "caption": "Duo-ish by night"
          },
          {
            "src": "../../assets/store-demo/duo-ish/3.webp",
            "caption": "Tasks, with buttons that press down"
          }
        ]
      },
      {
        "id": "kip-terminal",
        "name": "Kip Terminal",
        "category": "Themes",
        "tags": [
          "Dark",
          "Light",
          "Retro"
        ],
        "tagline": "An amber screen from 1983, scanlines and all.",
        "about": [
          "Everything in glowing amber monospace, with scanlines you can switch off when your eyes ask for it."
        ],
        "logo": "../../assets/store-demo/kip-terminal/logo.png",
        "repo": "official",
        "by": "PolyKit",
        "repoName": "Theme packs",
        "version": "1.0.0",
        "size": 62469,
        "updated": "Dec 16",
        "news": [
          "First release."
        ],
        "versions": [
          "1.0.0"
        ],
        "polykit": "3.1.0",
        "facts": [
          {
            "id": "window",
            "title": "Works in the PolyKit window",
            "detail": "It can see and change your notes, cards and tasks."
          },
          {
            "id": "shortcuts",
            "title": "Adds keyboard shortcuts",
            "detail": "Kip Terminal: CRT screen effect"
          }
        ],
        "shots": [
          {
            "src": "../../assets/store-demo/kip-terminal/1.webp",
            "caption": "Phosphor, for late nights"
          },
          {
            "src": "../../assets/store-demo/kip-terminal/2.webp",
            "caption": "Paper, for daylight"
          }
        ]
      },
      {
        "id": "atlas",
        "name": "Atlas",
        "category": "Question types",
        "tags": [
          "Geography",
          "Maps",
          "Languages"
        ],
        "tagline": "Pin a city. Find a country. Learn the map by touching it.",
        "about": [
          "Two new kinds of card for anything with a place in it: drop a pin where the city is, or click the country on a blank map.",
          "After you answer, the right place is marked on the same map as yours, so you see how far off you were."
        ],
        "logo": "../../assets/store-demo/atlas/logo.png",
        "repo": "official",
        "by": "PolyKit",
        "repoName": "Subject packs",
        "version": "1.0.1",
        "size": 483133,
        "updated": "Dec 23",
        "news": [
          "After you answer, the map shows the right place next to yours.",
          "Zooming in goes to where you moved the map."
        ],
        "versions": [
          "1.0.1",
          "1.0.0"
        ],
        "polykit": "3.0.3",
        "facts": [
          {
            "id": "window",
            "title": "Works in the PolyKit window",
            "detail": "It can see and change your notes, cards and tasks."
          },
          {
            "id": "questions",
            "title": "Adds question types",
            "detail": "Pin a place, Find the country"
          }
        ],
        "shots": [
          {
            "src": "../../assets/store-demo/atlas/1.webp",
            "caption": "Pin a place, and see how close you were"
          },
          {
            "src": "../../assets/store-demo/atlas/2.webp",
            "caption": "Find a country on a blank map"
          }
        ]
      },
      {
        "id": "graph-sketch",
        "name": "Graph Sketch",
        "category": "Question types",
        "tags": [
          "Maths",
          "Physics",
          "Drawing"
        ],
        "tagline": "Sketch curves, match equations and draw forces.",
        "about": [
          "For the questions a multiple choice can’t ask: sketch the function, type the equation of a curve, or draw every force on a block."
        ],
        "logo": "../../assets/store-demo/graph-sketch/logo.png",
        "repo": "official",
        "by": "PolyKit",
        "repoName": "Subject packs",
        "version": "1.0.1",
        "size": 46174,
        "updated": "Dec 23",
        "news": [
          "The right curve is drawn over yours when you show the answer."
        ],
        "versions": [
          "1.0.1",
          "1.0.0"
        ],
        "polykit": "3.0.3",
        "facts": [
          {
            "id": "window",
            "title": "Works in the PolyKit window",
            "detail": "It can see and change your notes, cards and tasks."
          },
          {
            "id": "questions",
            "title": "Adds question types",
            "detail": "Sketch a graph, Force diagram, Match the curve"
          }
        ],
        "shots": [
          {
            "src": "../../assets/store-demo/graph-sketch/1.webp",
            "caption": "Sketch the curve of a function"
          },
          {
            "src": "../../assets/store-demo/graph-sketch/2.webp",
            "caption": "Draw the forces on an object"
          },
          {
            "src": "../../assets/store-demo/graph-sketch/3.webp",
            "caption": "Match a curve with its equation"
          }
        ]
      },
      {
        "id": "chemistry-lab",
        "name": "Chemistry Lab",
        "category": "Question types",
        "tags": [
          "Chemistry",
          "Drawing"
        ],
        "tagline": "Draw the molecule instead of picking it from a list.",
        "about": [
          "Draw molecules and electron dot structures by hand. PolyKit checks atoms, bonds and charges, so any correct drawing counts, however you turn it."
        ],
        "logo": "../../assets/store-demo/chemistry-lab/logo.png",
        "repo": "official",
        "by": "PolyKit",
        "repoName": "Subject packs",
        "version": "1.0.1",
        "size": 41333,
        "updated": "Dec 23",
        "news": [
          "Answers are drawn for you when you show them, in the preview and in print."
        ],
        "versions": [
          "1.0.1",
          "1.0.0"
        ],
        "polykit": "3.0.3",
        "facts": [
          {
            "id": "window",
            "title": "Works in the PolyKit window",
            "detail": "It can see and change your notes, cards and tasks."
          },
          {
            "id": "questions",
            "title": "Adds question types",
            "detail": "Draw a molecule, Electron dot structure"
          }
        ],
        "shots": [
          {
            "src": "../../assets/store-demo/chemistry-lab/1.webp",
            "caption": "Draw a molecule, checked atom by atom"
          },
          {
            "src": "../../assets/store-demo/chemistry-lab/2.webp",
            "caption": "Electron dots, checked by the rules"
          }
        ]
      },
      {
        "id": "study-essentials",
        "name": "Study Essentials",
        "category": "Question types",
        "tags": [
          "Biology",
          "Medicine",
          "Drawing"
        ],
        "tagline": "Hide the labels on a picture, or connect a diagram.",
        "about": [
          "Two kinds of card that help in any subject: cover the labels on a picture and recall them one by one, or draw the arrows between the steps of a process."
        ],
        "logo": "../../assets/store-demo/study-essentials/logo.png",
        "repo": "official",
        "by": "PolyKit",
        "repoName": "Subject packs",
        "version": "1.0.1",
        "size": 33004,
        "updated": "Dec 23",
        "news": [
          "Arrows snap to the nearest box."
        ],
        "versions": [
          "1.0.1",
          "1.0.0"
        ],
        "polykit": "3.0.3",
        "facts": [
          {
            "id": "window",
            "title": "Works in the PolyKit window",
            "detail": "It can see and change your notes, cards and tasks."
          },
          {
            "id": "questions",
            "title": "Adds question types",
            "detail": "Connect the diagram, Hidden labels"
          }
        ],
        "shots": [
          {
            "src": "../../assets/store-demo/study-essentials/1.webp",
            "caption": "Connect the steps of a process"
          },
          {
            "src": "../../assets/store-demo/study-essentials/2.webp",
            "caption": "Hide labels, then recall them"
          }
        ]
      },
      {
        "id": "circuit-bench",
        "name": "Circuit Bench",
        "category": "Question types",
        "tags": [
          "Computer science",
          "Engineering",
          "Drawing"
        ],
        "tagline": "Wire gates and build state machines, tested by how they behave.",
        "about": [
          "Build a circuit that matches a truth table, or a machine that accepts the right strings. PolyKit runs what you built, so there is more than one right answer."
        ],
        "logo": "../../assets/store-demo/circuit-bench/logo.png",
        "repo": "official",
        "by": "PolyKit",
        "repoName": "Subject packs",
        "version": "1.0.1",
        "size": 36419,
        "updated": "Dec 23",
        "news": [
          "The sample answer to a state machine is drawn as a diagram."
        ],
        "versions": [
          "1.0.1",
          "1.0.0"
        ],
        "polykit": "3.0.3",
        "facts": [
          {
            "id": "window",
            "title": "Works in the PolyKit window",
            "detail": "It can see and change your notes, cards and tasks."
          },
          {
            "id": "questions",
            "title": "Adds question types",
            "detail": "Build a logic circuit, Build a state machine"
          }
        ],
        "shots": [
          {
            "src": "../../assets/store-demo/circuit-bench/1.webp",
            "caption": "Build a machine, and PolyKit runs it"
          }
        ]
      },
      {
        "id": "coderunner",
        "name": "CodeRunner",
        "category": "Question types",
        "tags": [
          "Computer science",
          "Coding"
        ],
        "tagline": "Write real code, and see it pass its tests.",
        "about": [
          "Programming questions that run your code on your own computer and check it against tests. CodeRunner quizzes pulled from Moodle keep working.",
          "You need the language itself installed, such as Python 3."
        ],
        "logo": "../../assets/store-demo/coderunner/logo.png",
        "repo": "official",
        "by": "PolyKit",
        "repoName": "Subject packs",
        "version": "1.0.3",
        "size": 65026,
        "updated": "Dec 28",
        "news": [
          "A program that stops with an error no longer passes."
        ],
        "versions": [
          "1.0.3",
          "1.0.2",
          "1.0.1",
          "1.0.0"
        ],
        "polykit": "4.0.0",
        "facts": [
          {
            "id": "main",
            "title": "Works in the background",
            "detail": "It can reach your files and the internet, like PolyKit itself."
          },
          {
            "id": "window",
            "title": "Works in the PolyKit window",
            "detail": "It can see and change your notes, cards and tasks."
          },
          {
            "id": "questions",
            "title": "Adds question types",
            "detail": "CodeRunner"
          }
        ],
        "shots": [
          {
            "src": "../../assets/store-demo/coderunner/1.webp",
            "caption": "Your code runs against its tests"
          }
        ]
      },
      {
        "id": "anki",
        "name": "Anki decks",
        "category": "Study tools",
        "tags": [
          "Flashcards",
          "Import"
        ],
        "tagline": "Bring your Anki decks along, with their pictures and progress.",
        "about": [
          "Pick a deck you exported from Anki, and its cards, pictures and tags arrive in Study Hub. With FSRS on, every card is due on the same day as before.",
          "Going the other way works too: export any PolyKit deck and open it in Anki on your phone."
        ],
        "logo": "../../assets/store-demo/anki/logo.png",
        "repo": "official",
        "by": "PolyKit",
        "repoName": "Anki decks",
        "version": "1.0.0",
        "size": 57294,
        "updated": "Dec 26",
        "news": [
          "First release: import .apkg and .colpkg files, and export decks to Anki."
        ],
        "versions": [
          "1.0.0"
        ],
        "polykit": "4.2.0",
        "facts": [
          {
            "id": "main",
            "title": "Works in the background",
            "detail": "It can reach your files and the internet, like PolyKit itself."
          },
          {
            "id": "window",
            "title": "Works in the PolyKit window",
            "detail": "It can see and change your notes, cards and tasks."
          }
        ],
        "shots": [
          {
            "src": "../../assets/store-demo/anki/1.webp",
            "caption": "One new line in the Import menu"
          }
        ]
      }
    ],
    "samples": [
      {
        "id": "study-corner",
        "name": "Study corner",
        "where": "github.com/example/study-corner",
        "by": "example",
        "addons": [
          {
            "id": "focus-sounds",
            "name": "Focus Sounds",
            "category": "Study tools",
            "tags": [
              "Focus",
              "Sound"
            ],
            "tagline": "Rain, a café or a train, while you study.",
            "logo": "",
            "about": [
              "A made-up addon for this mock, to show how one without a logo or pictures looks."
            ],
            "version": "1.0.0",
            "size": 2400000,
            "updated": "Dec 20",
            "polykit": ">=5.0.0",
            "news": [
              "First release."
            ],
            "versions": [
              "1.0.0"
            ],
            "shots": [],
            "facts": [
              {
                "id": "window",
                "title": "Works in the PolyKit window",
                "detail": "It can see and change your notes, cards and tasks."
              }
            ]
          }
        ]
      }
    ]
  };
})(typeof window !== 'undefined' ? window : globalThis);
