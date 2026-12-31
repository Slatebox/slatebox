// Whole resumes as people keep and paste them, all made up: [the text, what of it is told to stand where]. jobs: [title, where, when, how many lines
// of what they did], school: [what, where, when]. The last 10 were written after the reading was done.
export const WHOLE_RESUMES = [
  [
    ["make me a resume","Maya Delgado","Portland, OR | 555-0117 | maya.delgado@example.com","","EXPERIENCE","Store Manager, Green Leaf Market, 2021 to present","Led a team of 14 and cut waste by 20 percent","Shift Lead, Corner Books, 2017 to 2021","Ran the weekend team and the children's reading hour","","EDUCATION","Portland State University, BA in Business, 2017","Lincoln High School, 2013","","SKILLS","Scheduling, inventory, conflict resolution, Spanish"],
    {"name":"Maya Delgado","place":"Portland, OR","phone":"555-0117","email":"maya.delgado@example.com","jobs":[["Store Manager","Green Leaf Market","2021 to present",1],["Shift Lead","Corner Books","2017 to 2021",1]],"school":[["BA in Business","Portland State University","2017"],[null,"Lincoln High School","2013"]],"skills":["Scheduling","inventory","conflict resolution","Spanish"],"more":[]},
  ],
  [
    ["BRIDGET FALLON, RN","Duluth, MN 55802 • (218) 555-0163 • bfallon@example.com","","PROFESSIONAL SUMMARY","Calm under pressure, with ten years on busy wards.","","WORK EXPERIENCE","St. Agnes Hospital — Charge Nurse","March 2019 – Present","• Runs a floor of 24 beds","• Trained 11 new nurses","Lakeview Clinic — Staff Nurse","June 2014 – February 2019","• Took over the vaccine days","","EDUCATION","College of St. Scholastica, BSN","2014"],
    {"name":"BRIDGET FALLON","about":"Calm under pressure, with ten years on busy wards.","jobs":[["Charge Nurse","St. Agnes Hospital","March 2019 – Present",2],["Staff Nurse","Lakeview Clinic","June 2014 – February 2019",1]],"school":[["BSN","College of St. Scholastica","2014"]]},
  ],
  [
    ["Resume","Rosa Marin","rosa.marin@example.com","Experience","Cashier, Food Barn\t\t\t2012 - 2014","Shift Supervisor, Food Barn\t\t2014 - 2018","Store Manager, Food Barn\t\t\t2018 - Present","Education","West High School\t\t2012","Languages: Spanish, English"],
    {"name":"Rosa Marin","jobs":[["Store Manager","Food Barn","2018 - Present",0],["Shift Supervisor","Food Barn","2014 - 2018",0],["Cashier","Food Barn","2012 - 2014",0]],"school":[[null,"West High School","2012"]],"languages":["Spanish","English"]},
  ],
  [
    ["Nkechi Obi","12 Rosewood Avenue, Leicester, LE2 1AB","+44 116 555 0190","nkechi@example.com","EMPLOYMENT","2022 - Present: Head Chef, The Copper Pot","2018 - 2022: Sous Chef, Lamb Inn","EDUCATION","Leicester College, NVQ Level 3, 2017","INTERESTS","Foot races and old maps"],
    {"name":"Nkechi Obi","place":"12 Rosewood Avenue, Leicester, LE2 1AB","phone":"+44 116 555 0190","jobs":[["Head Chef","The Copper Pot","2022 - Present",0],["Sous Chef","Lamb Inn","2018 - 2022",0]],"school":[["NVQ Level 3","Leicester College","2017"]],"more":["Interests: Foot races and old maps"]},
  ],
  [
    ["Katrin Vogel","katrin.vogel@example.com | +49 30 5550 0123","Berufserfahrung","Buchhalterin, Nordlicht GmbH, 2016 - heute","Verkäuferin, Kaufhaus Süd, 2012 - 2016","Ausbildung","Goethe-Gymnasium, Abitur 2012","Kenntnisse","DATEV, Excel","Sprachen","Deutsch, Englisch"],
    {"name":"Katrin Vogel","jobs":[["Buchhalterin","Nordlicht GmbH","2016 - heute",0],["Verkäuferin","Kaufhaus Süd","2012 - 2016",0]],"school":[["Abitur","Goethe-Gymnasium","2012"]],"skills":["DATEV","Excel"],"languages":["Deutsch","Englisch"]},
  ],
  [
    ["Will Grady","willgrady@example.com","OBJECTIVE","Honest work with a crew that shows up.","EXPERIENCE","Roofer","Blue Sky Roofing","2015 to 2025","Laborer","Blue Sky Roofing","2010 to 2015","EDUCATION","GED","CERTIFICATIONS","OSHA 10, forklift license"],
    {"name":"Will Grady","about":"Honest work with a crew that shows up.","jobs":[["Roofer","Blue Sky Roofing","2015 to 2025",0],["Laborer","Blue Sky Roofing","2010 to 2015",0]],"school":[["GED",null,null]],"more":["Certifications: OSHA 10, forklift license"]},
  ],
  [
    ["LUIS ORTEGA                 EDUCATION","Forklift operator           Eastside High School 2009","(555) 010-0133              EXPERIENCE","luis@example.com            Forklift operator, Dockside, 2010 to present","SKILLS                      Packer, Dockside, 2009 to 2010","Loading plans","Spanish"],
    {"name":"LUIS ORTEGA","role":"Forklift operator","jobs":[["Forklift operator","Dockside","2010 to present",0],["Packer","Dockside","2009 to 2010",0]],"school":[[null,"Eastside High School","2009"]],"skills":["Loading plans","Spanish"]},
  ],
  [
    ["here is my resume, please make it look good:","","Jordan Ellis","Boise, Idaho","208-555-0146 · jordan.ellis@example.com · linkedin.com/in/jordanellis","","Summary","Electrician who likes old houses. Twelve years, no accidents.","","Work History","Electrician at Bright Line Electric","Boise, ID","2016 to present","- Rewired 40 houses built before 1950","- Teaches two apprentices","Apprentice Electrician at Hollis & Sons","2013 to 2016","- Pulled cable, kept the van stocked","","Education","College of Western Idaho, Electrical Program, 2013","","Licenses","Journeyman, State of Idaho, 2016","","References","Ted Hollis, 208-555-0101"],
    {"name":"Jordan Ellis","place":"Boise, Idaho","link":"linkedin.com/in/jordanellis","jobs":[["Electrician","Bright Line Electric, Boise, ID","2016 to present",2],["Apprentice Electrician","Hollis & Sons","2013 to 2016",1]],"more":["Licenses: Journeyman, State of Idaho, 2016","References: Ted Hollis, 208-555-0101"]},
  ],
  [
    ["Aisha Khan","Civil Engineer","Leeds, UK","aisha@example.com","+44 7700 900111","","Experience","Arup","Engineer","Sept 2014 - Aug 2020","Checked bridge drawings for three counties.","Wrote the flood report for York.","Mott & Lane","Senior Engineer","Aug 2020 - present","Leads a group of six.","","Education","University of Leeds","MEng Civil Engineering","2010 - 2014"],
    {"name":"Aisha Khan","role":"Civil Engineer","jobs":[["Senior Engineer","Mott & Lane","Aug 2020 - present",1],["Engineer","Arup","Sept 2014 - Aug 2020",2]],"school":[["MEng Civil Engineering","University of Leeds","2010 - 2014"]]},
  ],
  [
    ["EDUCATION","Howard University, BA English, 2019","EXPERIENCE","Copy Editor, The Daily Post, 2021-present","Intern, City Magazine, summer 2018","SKILLS","AP style; fact checking; InDesign","Denise Carter","denise.carter@example.com","202-555-0133"],
    {"name":"Denise Carter","email":"denise.carter@example.com","phone":"202-555-0133","jobs":[["Copy Editor","The Daily Post","2021-present",0],["Intern","City Magazine","summer 2018",0]],"school":[["BA English","Howard University","2019"]],"skills":["AP style","fact checking","InDesign"]},
  ],
  [
    ["Name: Chidi Eze","Phone: 555 0126","Email: chidi@example.com","Address: 14 Palm Close, Lagos","Education:","Hill College, 2010","Experience:","Bus driver, City Transit, 2011-2024","Never missed a shift."],
    {"name":"Chidi Eze","phone":"555 0126","email":"chidi@example.com","place":"14 Palm Close, Lagos","jobs":[["Bus driver","City Transit","2011-2024",1]],"school":[[null,"Hill College","2010"]]},
  ],
  [
    ["Carmen Ruiz Ortega","Enfermera","carmenruiz@example.com","Experiencia","Enfermera, Hospital del Mar, 2015 - actualidad","Cuida de 18 pacientes por turno.","Auxiliar, Clínica Sol, 2012 - 2015","Formación","Universidad de Sevilla, Grado en Enfermería, 2014","Idiomas","Español, inglés"],
    {"name":"Carmen Ruiz Ortega","role":"Enfermera","jobs":[["Enfermera","Hospital del Mar","2015 - actualidad",1],["Auxiliar","Clínica Sol","2012 - 2015",0]],"school":[["Grado en Enfermería","Universidad de Sevilla","2014"]],"languages":["Español","inglés"]},
  ],
  [
    ["Tomas Varga","Welder","555-0133 | tomas@example.com","Experience","Bay Yard, Welder (2015 to now)","Ship repair, pipe and plate. AWS certified.","Delta Tanks, Welder Helper (2012 to 2015)","Education","Laney College, welding certificate (2012)","Hobbies","Restoring motorcycles"],
    {"name":"Tomas Varga","role":"Welder","jobs":[["Welder","Bay Yard","2015 to now",1],["Welder Helper","Delta Tanks","2012 to 2015",0]],"school":[["welding certificate","Laney College","2012"]],"more":["Hobbies: Restoring motorcycles"]},
  ],
  [
    ["jordan blake","line cook","jordan.blake@example.com","experience","line cook, rosies diner, 2019-2024","dishwasher, the mill, 2017-2019","education","lane college, culinary certificate, 2018","skills","grill, prep, spanish"],
    {"name":"jordan blake","role":"line cook","jobs":[["line cook","rosies diner","2019-2024",0],["dishwasher","the mill","2017-2019",0]],"school":[["culinary certificate","lane college","2018"]],"skills":["grill","prep","spanish"]},
  ],
  [
    ["PRIYA RAMAN","Product Designer | Bristol | priya@example.com | priyaraman.example","EXPERIENCE","Senior Product Designer | Tidewater | 2020 – Present","• Redesigned checkout; returns fell by a third","• Runs a weekly critique","Designer | Moss Studio | 2017 – 2020","• Brand and web for 14 small shops","EDUCATION","BA Graphic Design | University of the West | 2017","AWARDS","Regional design prize, 2022"],
    {"name":"PRIYA RAMAN","role":"Product Designer","link":"priyaraman.example","jobs":[["Senior Product Designer","Tidewater","2020 – Present",2],["Designer","Moss Studio","2017 – 2020",1]],"school":[["BA Graphic Design","University of the West","2017"]],"more":["Bristol","Awards: Regional design prize, 2022"]},
  ],
  [
    ["Hiro Tanaka","htanaka@example.com","","Education","Georgia Tech, BS Computer Science, expected 2026","Technical Skills","Languages: Python, SQL, Go","Tools: Git, Docker","Projects","Weather app for sailors, 900 users","Campus bus tracker","Volunteer Experience","Code club helper, Midtown Library, 2024"],
    {"name":"Hiro Tanaka","school":[["BS Computer Science","Georgia Tech","expected 2026"]],"more":["Projects: Weather app for sailors, 900 users","Campus bus tracker","Volunteer Experience: Code club helper, Midtown Library, 2024"]},
  ],
  [
    ["Marcus Hill","hill@example.com","Experience","Assistant Manager, Hill Hardware, 2015 to 2019","Opened the store six days a week","Manager, Hill Hardware, 2019 to 2025","Set up the first online orders","Education","Hill College, 2014"],
    {"jobs":[["Manager","Hill Hardware","2019 to 2025",1],["Assistant Manager","Hill Hardware","2015 to 2019",1]]},
  ],
  [
    ["Élodie Marchand","elodie.marchand@example.com","Paris, France","Expérience professionnelle","Graphiste, Studio Lune, 2019 - présent","Affiches et livres pour enfants.","Formation","École Estienne, 2018","Langues","Français, anglais"],
    {"name":"Élodie Marchand","place":"Paris, France","jobs":[["Graphiste","Studio Lune","2019 - présent",1]],"school":[[null,"École Estienne","2018"]],"languages":["Français","anglais"]},
  ],
  [
    ["Owen Price","owen@owenprice.example","07700 900188","18 Fern Close, Bristol BS1 4XX","Employment history","Joiner, Price & Son, Bristol, 2009 to present","Qualifications","NVQ Level 3 in Bench Joinery","Education","Filton College, 2008"],
    {"name":"Owen Price","place":"18 Fern Close, Bristol BS1 4XX","jobs":[["Joiner","Price & Son, Bristol","2009 to present",0]],"more":["Qualifications: NVQ Level 3 in Bench Joinery"]},
  ],
  [
    ["Grace Okoro, Registered Nurse","gokoro@example.com, 555-0159","Experience","Mercy Hospital, Registered Nurse, 06/2015 to present","Howell Clinic, Nurse Aide, 01/2012 to 05/2015","Education","Howell College, BSN, 2015","Skills: triage, IV, charting"],
    {"name":"Grace Okoro","role":"Registered Nurse","jobs":[["Registered Nurse","Mercy Hospital","06/2015 to present",0],["Nurse Aide","Howell Clinic","01/2012 to 05/2015",0]],"school":[["BSN","Howell College","2015"]],"skills":["triage","IV","charting"]},
  ],
  [
    ["Teresa Lind","teresa.lind@example.com","Experience","Office manager for a family dentist. Books, phones, payroll, and the fish tank.","Before that, front desk at two hotels.","Education","Some college"],
    {"name":"Teresa Lind"},
  ],
  [
    ["Ben Ortiz","ben.ortiz@example.com","Experience","Coach, Eastside Tigers, 2020 to present","Coach, Westside Bears, 2018 to 2020","Referee, County League, 2016 to 2018","Counselor, Camp Pine, 2015","Lifeguard, City Pool, 2014","Clerk, Corner Video, 2013","Paper route, 2010 to 2012","Education","East High School, 2014","State College, BS Kinesiology, 2018"],
    {"jobs":[["Coach","Eastside Tigers","2020 to present",0],["Coach","Westside Bears","2018 to 2020",0],["Referee","County League","2016 to 2018",0],["Counselor","Camp Pine","2015",0],["Lifeguard","City Pool","2014",0],["Clerk","Corner Video","2013",0],["Paper route",null,"2010 to 2012",0]],"school":[["BS Kinesiology","State College","2018"],[null,"East High School","2014"]]},
  ],
  [
    ["My resume","Sam Whitaker","4410 Juniper St Apt 5","Denver, CO 80210","sam.w@example.com","PLUMBER","EXPERIENCE","Plumber, FlowRight, 2020-present","Plumber's helper, FlowRight, 2018-2020","EDUCATION","Trade school 2019","I also play the cello."],
    {"name":"Sam Whitaker","place":"4410 Juniper St Apt 5, Denver, CO 80210","role":"PLUMBER","jobs":[["Plumber","FlowRight","2020-present",0],["Plumber's helper","FlowRight","2018-2020",0]]},
  ],
  [
    ["Yuki Mori","yuki.mori@example.com","EXPERIENCE","Translator","Freelance","2015 to present","Books and patents, Japanese to English.","Interpreter","Harbor Court","2012 to 2015","EDUCATION","MA Translation","Kobe University","2012"],
    {"name":"Yuki Mori","jobs":[["Translator","Freelance","2015 to present",1],["Interpreter","Harbor Court","2012 to 2015",0]],"school":[["MA Translation","Kobe University","2012"]]},
  ],
  [
    ["EXPERIENCE","Store Manager, Food Barn, 2018 to present","EDUCATION","West High School, 2012","SKILLS","Buying, hiring","555-0100"],
    {"name":null,"phone":"555-0100","jobs":[["Store Manager","Food Barn","2018 to present",0]],"school":[[null,"West High School","2012"]],"skills":["Buying","hiring"]},
  ],
  [
    ["Walter Nyberg","walter.nyberg@example.com | 612-555-0109 | Duluth, MN","Summary","Thirty years of moving freight and people.","Experience","Dispatcher, Northline Freight, 2022 to present","- Kept the books for three sites","- Cut late deliveries from 14 a month to 2","- Trained every new hire for four years","- Set up the shared calendar the whole floor still uses","- Handled refunds up to $500","Yard Supervisor, Iron Range Haulage, 2019 to 2022","- Kept the books for three sites","- Cut late deliveries from 14 a month to 2","- Trained every new hire for four years","- Set up the shared calendar the whole floor still uses","- Handled refunds up to $500","Fleet Manager, Superior Cold Storage, 2016 to 2019","- Kept the books for three sites","- Cut late deliveries from 14 a month to 2","- Trained every new hire for four years","- Set up the shared calendar the whole floor still uses","- Handled refunds up to $500","Route Planner, Harbor Transit, 2013 to 2016","- Kept the books for three sites","- Cut late deliveries from 14 a month to 2","- Trained every new hire for four years","- Set up the shared calendar the whole floor still uses","- Handled refunds up to $500","Driver, Blue Ox Trucking, 2010 to 2013","- Kept the books for three sites","- Cut late deliveries from 14 a month to 2","- Trained every new hire for four years","Dock Lead, Twin Ports Dock, 2007 to 2010","- Kept the books for three sites","- Cut late deliveries from 14 a month to 2","- Trained every new hire for four years","Safety Trainer, Mesabi Lines, 2004 to 2007","- Kept the books for three sites","- Cut late deliveries from 14 a month to 2","- Trained every new hire for four years","Loader, Lake Parcel, 2001 to 2004","- Kept the books for three sites","- Cut late deliveries from 14 a month to 2","- Trained every new hire for four years","Clerk, Cedar Supply, 1998 to 2001","- Kept the books for three sites","- Cut late deliveries from 14 a month to 2","- Trained every new hire for four years","Night Watchman, Granite Works, 1995 to 1998","- Kept the books for three sites","- Cut late deliveries from 14 a month to 2","- Trained every new hire for four years","Courier, Quick Post, 1992 to 1995","- Kept the books for three sites","- Cut late deliveries from 14 a month to 2","- Trained every new hire for four years","Education","Duluth Central High School, 1991","Skills","Routing software, forklift, CDL Class A, payroll, Norwegian"],
    {"name":"Walter Nyberg"},
  ],
  [
    ["Resume of Imani Brooks","Atlanta, GA 30303","404.555.0175","imani.brooks@example.com","","WORK EXPERIENCE","","Piedmont Academy, Atlanta, GA","5th Grade Teacher                    Aug 2018 – Present","• Raised reading scores two years running","• Coaches the chess club","","Peach County Schools, Fort Valley, GA","Substitute Teacher                    2016 – 2018","","EDUCATION","Spelman College, Atlanta, GA","B.A. in Education                    May 2016","","CERTIFICATIONS","Georgia T-5 teaching certificate"],
    {"name":"Imani Brooks","jobs":[["5th Grade Teacher","Piedmont Academy, Atlanta, GA","Aug 2018 – Present",2],["Substitute Teacher","Peach County Schools, Fort Valley, GA","2016 – 2018",0]],"school":[["B.A. in Education","Spelman College, Atlanta, GA","May 2016"]]},
  ],
  [
    ["Lena Fischer","lena@example.com","Berufserfahrung","03/2018 – heute  Projektleiterin, Brückner AG, Hamburg","- Führt ein Team von acht Leuten","09/2013 – 02/2018  Bauzeichnerin, Büro Kranz, Kiel","Ausbildung","2013  Technische Universität Hamburg, Bachelor Bauwesen","Sprachkenntnisse","Deutsch, Englisch, Dänisch"],
    {"name":"Lena Fischer","jobs":[["Projektleiterin","Brückner AG, Hamburg","03/2018 – heute",1],["Bauzeichnerin","Büro Kranz, Kiel","09/2013 – 02/2018",0]],"school":[["Bachelor Bauwesen","Technische Universität Hamburg","2013"]]},
  ],
  [
    ["Dev Patel","Software Engineer","dev@example.com | github.com/devpatel","EXPERIENCE","Software Engineer II, Parcelly (Remote)","Jan 2022 - Present","* Built the label printer service in Go","* On call one week in six","Software Engineer, Tiny Bank, New York, NY","Jul 2019 - Dec 2021","* Moved nightly jobs from 6 hours to 40 minutes","EDUCATION","Rutgers University","B.S. Computer Science, GPA 3.7","2015 - 2019","SKILLS","Languages: Go, TypeScript, SQL","Infra: Kubernetes, Terraform"],
    {"name":"Dev Patel","role":"Software Engineer","jobs":[["Software Engineer II","Parcelly (Remote)","Jan 2022 - Present",2],["Software Engineer","Tiny Bank, New York, NY","Jul 2019 - Dec 2021",1]],"school":[["B.S. Computer Science, GPA 3.7","Rutgers University","2015 - 2019"]]},
  ],
  [
    ["Curriculum Vitae","Marta Kowalska","ul. Lipowa 4, Kraków","+48 12 555 01 90","marta.k@example.com","Work experience","Pastry chef — Café Aniela — since 2017","Makes the wedding cakes.","Baker — Piekarnia Nowak — 2011 to 2017","Education","Culinary School No. 2, Kraków, 2011","Interests","Long walks, choir"],
    {"name":"Marta Kowalska","jobs":[["Pastry chef","Café Aniela","since 2017",1],["Baker","Piekarnia Nowak","2011 to 2017",0]]},
  ],
  [
    ["Tyrone Webb","555-0188","tyrone.webb@example.com","Objective: a warehouse job with day shifts","Work","Stocker at Big Save 2022-now","Mover at Two Guys Moving 2020-2022","School","Roosevelt High, graduated 2020","Skills","lifting 80 lbs, pallet jack, on time every day"],
    {"name":"Tyrone Webb","jobs":[["Stocker","Big Save","2022-now",0],["Mover","Two Guys Moving","2020-2022",0]]},
  ],
  [
    ["SUSAN CHO, CPA","Seattle, WA · susan.cho@example.com · 206-555-0121","PROFILE","Accountant for nonprofits.","EXPERIENCE","Controller","Food Lifeline, Seattle, WA","June 2020 to Present","Owns the audit and a $9M budget.","Senior Accountant","Bell & Ray LLP, Tacoma, WA","May 2014 to June 2020","Prepared 60 returns a season.","EDUCATION","University of Washington, MAcc, 2014","Western Washington University, BA Accounting, 2012","MEMBERSHIPS","Washington Society of CPAs"],
    {"name":"SUSAN CHO","jobs":[["Controller","Food Lifeline, Seattle, WA","June 2020 to Present",1],["Senior Accountant","Bell & Ray LLP, Tacoma, WA","May 2014 to June 2020",1]],"school":[["MAcc","University of Washington","2014"],["BA Accounting","Western Washington University","2012"]]},
  ],
  [
    ["Omar Haddad","omar@example.com","Experience","Barber, Sharp Cuts (2019 - present)","Barber, self employed (2015 - 2019)","Education","Milan Institute, Barber program (2015)","Volunteer","Free haircuts at the shelter, every first Monday","Awards","Best fade, Tri-City Expo 2023"],
    {"name":"Omar Haddad","jobs":[["Barber","Sharp Cuts","2019 - present",0],["Barber","self employed","2015 - 2019",0]],"school":[["Barber program","Milan Institute","2015"]]},
  ],
  [
    ["Paulo Mendes","paulo.mendes@example.com","Experiência","Motorista, Viação Sul, 2016 - atual","Entregador, Pão Quente, 2012 - 2016","Formação","Escola Estadual Central, 2011","Idiomas","Português, espanhol"],
    {"name":"Paulo Mendes","jobs":[["Motorista","Viação Sul","2016 - atual",0],["Entregador","Pão Quente","2012 - 2016",0]]},
  ],
  [
    ["Hannah Reed","hannah.reed@example.com","EXPERIENCE","Head of Growth, Kettle, 2023 - Present","Grew signups 3x in a year without ads.","Marketing Lead, Kettle, 2021 - 2023","Analyst, Orchard Data, 2018 - 2021","PUBLICATIONS","\"Small lists, big replies\", Mail Weekly, 2022","EDUCATION","Oberlin College, BA Economics, 2018"],
    {"name":"Hannah Reed","jobs":[["Head of Growth","Kettle","2023 - Present",1],["Marketing Lead","Kettle","2021 - 2023",0],["Analyst","Orchard Data","2018 - 2021",0]],"school":[["BA Economics","Oberlin College","2018"]]},
  ],
].map(([lines, want]) => [lines.join('\n'), want])
