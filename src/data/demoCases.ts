import type { LegalCase } from '../types/lexia';

export const DEMO_CASES: LegalCase[] = [
  {
    id: 'demo-belvedere-moreau',
    reference: 'LEX-2025-014',
    title: 'SCI Belvédère c/ SARL Moreau Bâtiment',
    domain: 'Droit de la construction',
    secondaryDomains: ['Droit des contrats', 'Droit des assurances'],
    jurisdiction: 'Tribunal judiciaire de Lyon',
    description:
      'Litige fictif relatif à des désordres d’étanchéité et à un retard de livraison allégué suite au marché de travaux du 14 mars 2024 pour la rénovation de la résidence Le Belvédère.',
    status: 'nouveau',
    createdAt: '2025-02-04T09:30:00.000Z',
    updatedAt: '2025-02-12T16:15:00.000Z',
    isDemo: true,
    documents: [
      {
        id: 'doc-belv-1',
        name: 'Marche_Travaux_Belvedere_2024.txt',
        type: 'txt',
        sizeBytes: 2450,
        addedAt: '2025-02-04T09:32:00.000Z',
        category: 'contrat',
        extractionNote: 'Marché privé initial d’entreprise générale (fictif)',
        extractedText: `[Page 1]
CONTRAT DE MARCHÉ PRIVÉ DE TRAVAUX — RÉNOVATION RÉSIDENCE LE BELVÉDÈRE
Entre les soussignés :
1. La SCI LE BELVÉDÈRE, capital 100 000 €, RCS Lyon 812 345 678, représentée par son gérant M. Charles Vignaud, ci-après « le Maître de l'Ouvrage » ;
2. La SARL MOREAU BÂTIMENT, capital 50 000 €, RCS Lyon 498 765 432, représentée par son gérant M. Stéphane Moreau, ci-après « l'Entrepreneur Principal » ;
En présence du Maître d'Œuvre : Cabinet ArchiLyon (M. Paul Dufresne, Architecte DPLG).

Article 2 — Consistance des travaux : Réfection complète du clos et couvert, toitures-terrasses et façades de l'immeuble situé 14 rue de la République, 69002 Lyon.
Article 4 — Prix forfaitaire : Le marché est conclu à forfait non révisable pour la somme de 185 000,00 € Hors Taxes (soit 222 000,00 € TTC).
Article 5 — Calendrier d'exécution : Les travaux démarrent le 2 avril 2024. La date limite impérative d'achèvement de l'ensemble des lots est fixée au 30 septembre 2024. Tout décalage doit faire l'objet d'un avenant écrit signé des parties après avis écrit du Maître d'Œuvre.
Article 7 — Pénalités de retard : En cas de dépassement de la date d'achèvement non justifié par des intempéries officielles constatées par le Maître d'Œuvre, l'entrepreneur est redevable d'une pénalité forfaitaire de 350,00 € par jour calendaire de retard, exigible 8 jours après mise en demeure infructueuse.
Article 9 — Réception des travaux : La réception des travaux ne peut résulter que d'un procès-verbal contradictoire signé par le Maître de l'Ouvrage et l'Entrepreneur. La prise de possession des lieux ne vaut en aucun cas réception tacite.
Fait à Lyon, le 14 mars 2024. Signatures : C. Vignaud (SCI) / S. Moreau (SARL).`,
      },
      {
        id: 'doc-belv-2',
        name: 'Avenant_1_Travaux_Modificatifs_2024-06-28.txt',
        type: 'txt',
        sizeBytes: 1350,
        addedAt: '2025-02-04T09:34:00.000Z',
        category: 'contrat',
        extractionNote: 'Avenant n° 1 signé entre les parties sans visa de l’architecte',
        extractedText: `[Page 1]
AVENANT N° 1 AU MARCHÉ DU 14 MARS 2024
Entre la SCI LE BELVÉDÈRE et la SARL MOREAU BÂTIMENT.
Considérant les demandes formulées par le Maître d'Ouvrage lors de la réunion de chantier n° 8 du 18 juin 2024 (dévoiement des réseaux d'eaux pluviales et création d'une isolation thermique renforcée sur la terrasse lot 3) :
1. Travaux supplémentaires acceptés : montant fixé à 18 500,00 € HT (22 200,00 € TTC).
2. Délais : L'entrepreneur sollicite une prorogation du délai global d'exécution de 4 semaines (report estimé au 28 octobre 2024).
[NOTE D'ANALYSE : L'avenant porte les signatures de M. Vignaud et de M. Moreau au 28 juin 2024. Toutefois, le paragraphe concernant la prorogation des délais comporte la mention manuscrite « sous réserve de validation planning par ArchiLyon », sans signature ni visa ultérieur de l'architecte.]`,
      },
      {
        id: 'doc-belv-3',
        name: 'Contrat_Sous_Traitance_Bati_Etanche_2024-04-02.txt',
        type: 'txt',
        sizeBytes: 1220,
        addedAt: '2025-02-04T09:36:00.000Z',
        category: 'contrat',
        extractionNote: 'Contrat de sous-traitance occulte non agréé par le maître d’ouvrage',
        extractedText: `[Page 1]
CONTRAT DE SOUS-TRAITANCE DU LOT ÉTANCHÉITÉ
Entre la SARL MOREAU BÂTIMENT (Entrepreneur principal) et l'EURL BATI-ÉTANCHE (M. Youssef Nader, Sous-traitant).
Objet : Réalisation du complexe d'étanchéité multicouche bitumineuse sur les toitures-terrasses des lots 3 et 4 de la résidence Le Belvédère.
Montant forfaitaire : 42 000,00 € HT.
Délai d'exécution : Intervention du 1er mai au 15 juillet 2024.
[NOTE CRITIQUE : Le dossier ne comporte aucun acte d'acceptation de l'EURL Bati-Étanche ni d'agrément de ses conditions de paiement par la SCI Belvédère, au sens de l'article 3 de la loi n° 75-1334 du 31 décembre 1975.]`,
      },
      {
        id: 'doc-belv-4',
        name: 'Mise_en_demeure_SCI_Belvedere_2024-11-05.txt',
        type: 'txt',
        sizeBytes: 1580,
        addedAt: '2025-02-04T09:38:00.000Z',
        category: 'correspondance',
        extractionNote: 'Mise en demeure recommandée avec AR adressée par l’avocat du MOA',
        extractedText: `[Page 1]
CABINET D'AVOCATS ME LAURENT — BARREAU DE LYON
Par Lettre Recommandée avec Accusé de Réception N° 1A 198 472 901 3
Lyon, le 5 novembre 2024
À l'attention de : SARL MOREAU BÂTIMENT, 42 route de Vienne, 69008 Lyon

Objet : MISE EN DEMEURE FORMELLE — Abandon de chantier, retard contractuel de livraison et désordres d'infiltrations majeurs (Résidence Le Belvédère).

Maître, Monsieur le Gérant,
J'interviens pour le compte de la SCI LE BELVÉDÈRE.
1. Retard de livraison : En vertu de l'article 5 du marché du 14 mars 2024, la livraison devait intervenir le 30 septembre 2024. À ce jour, le chantier accuse 36 jours de retard injustifié. Conformément à l'article 7, les pénalités de retard s'élèvent d'ores et déjà à 12 600,00 € (36 x 350 €).
2. Malfaçons et infiltrations : Les pluies d'octobre 2024 ont provoqué des infiltrations d'eau massives à travers la toiture-terrasse du lot 3, dégradant les faux-plafonds et parquets de l'appartement témoin (dommages évalués à 28 500 €).
En conséquence, je vous mets en demeure :
- De reprendre les travaux sous huitaine et d'achever le chantier sans délai ;
- De nous régler la somme provisionnelle de 41 100,00 € au titre des pénalités et préjudices.
À défaut, la SCI saisira le Juge des référés du Tribunal judiciaire de Lyon en référé-expertise (art. 145 CPC) et résiliation aux torts exclusifs.`,
      },
      {
        id: 'doc-belv-5',
        name: 'Reponse_SARL_Moreau_Contestation_2024-11-14.txt',
        type: 'txt',
        sizeBytes: 1650,
        addedAt: '2025-02-05T11:20:00.000Z',
        category: 'correspondance',
        extractionNote: 'Courrier en réponse de l’entrepreneur invoquant l’exception d’inexécution',
        extractedText: `[Page 1]
SARL MOREAU BÂTIMENT — Direction Juridique & Travaux
Lyon, le 14 novembre 2024
À : Me Laurent, Conseil de la SCI Belvédère

Objet : Réponse à mise en demeure du 5 novembre 2024 — Contestation formelle et exception d'inexécution.

Maître,
Nous réfutons vigoureusement vos accusations d'abandon de chantier et de retard imputable :
1. Imputation des retards : L'avenant n° 1 du 28 juin 2024 a repoussé l'achèvement de 4 semaines. De plus, 18 journées d'intempéries officielles (pluies continues et alertes vents violents) ont été relevées entre mai et septembre 2024, suspendant de plein droit les délais selon les règles professionnelles.
2. Exception d'inexécution : La SCI Belvédère refuse de régler la situation de travaux n° 4 d'un montant de 32 400,00 € TTC émise le 15 septembre 2024 et exigible depuis le 15 octobre 2024, malgré nos relances.
En application de l'article 1219 du Code civil, nous avons valablement suspendu nos prestations le 20 octobre 2024 tant que cet arriéré n'est pas régularisé.
3. Désordres d'infiltrations : Nous contestons tout vice d'étanchéité. Si des infiltrations existent, elles résultent des gaines d'aération que votre cliente a fait poser par un tiers non identifié.
[PIÈCES MENTIONNÉES MAIS MANQUANTES : Les attestations météo et le relevé des situations impayées ne sont pas joints à ce pli.]`,
      },
      {
        id: 'doc-belv-6',
        name: 'Constat_Commissaire_Justice_Me_Girard_2024-11-08.txt',
        type: 'txt',
        sizeBytes: 1420,
        addedAt: '2025-02-05T14:10:00.000Z',
        category: 'preuve',
        extractionNote: 'Procès-verbal de constat officiel d’huissier / commissaire de justice',
        extractedText: `[Page 1]
SELARL GIRARD & ASSOCIÉS — COMMISSAIRES DE JUSTICE À LYON
PROCÈS-VERBAL DE CONSTAT DU 8 NOVEMBRE 2024 (10H30)
À la requête de la SCI LE BELVÉDÈRE.
Je soussigné, Me Antoine Girard, Commissaire de Justice :
Je me suis transporté au 14 rue de la République à Lyon, dans l'appartement duplex situé au 3e étage (Lot 3).
Constatations matérielles :
- Dans le séjour principal, je constate la présence d'une auréole brunâtre d'environ 1,80 m x 0,90 m sur le faux-plafond en plaque de plâtre, avec cloquage de la peinture et présence d'un goutte-à-goutte lent capté par une bassine en plastique.
- L'humidimètre à pointes de contact relève un taux d'humidité de 88 % au centre de la tache (saturation hydrique).
- Le parquet massif en chêne présente un gondolage marqué sur une surface d'environ 6 m².
- Je monte sur la toiture-terrasse surplombant ce lot : je note la présence d'une stagnation d'eau pluviale d'environ 3 cm de profondeur au droit du relevé d'étanchéité nord, semblant traduire un défaut de pente vers la crapaudine d'évacuation.
De tout ce que dessus, j'ai dressé le présent procès-verbal pour servir et valoir ce que de droit.`,
      },
      {
        id: 'doc-belv-7',
        name: 'Rapport_Chantier_Cabinet_ArchiLyon_2024-11-20.txt',
        type: 'txt',
        sizeBytes: 1520,
        addedAt: '2025-02-06T09:15:00.000Z',
        category: 'preuve',
        extractionNote: 'Compte-rendu de maîtrise d’œuvre et analyse technique contradictoire',
        extractedText: `[Page 1]
CABINET ARCHILYON — RAPPORT DE MAÎTRISE D'ŒUVRE N° 18 (20 NOVEMBRE 2024)
Projet : Résidence Le Belvédère — Rénovation.
Maître d'Œuvre : Paul Dufresne, Architecte DPLG.

Synthèse objective de la situation de chantier :
1. Point sur les intempéries alléguées par Moreau Bâtiment :
Sur les 18 journées revendiquées par l'entrepreneur, l'examen des bulletins officiels Météo-France de la station de Lyon-Bron n'établit que 4 journées réelles d'intempéries indemnisables ou suspensives au sens des critères du BTP (précipitations > 15 mm/j ou vent > 60 km/h). 14 journées sont donc infondées.
2. Examen technique des désordres en toiture-terrasse :
Le défaut de pente constaté au-dessus du lot 3 constitue une non-conformité manifeste au DTU 43.1 (Pente minimale requise de 1 % non respectée ; contre-pente mesurée à -0,5 %). La responsabilité technique de l'entreprise générale et de son sous-traitant d'étanchéité est avérée sur ce poste.
3. Absence de réception :
Aucun procès-verbal de réception, même avec réserves, n'a été régularisé. Les garanties légales post-réception (décennale art. 1792 C. civ., biennale art. 1792-3 C. civ.) ne sont donc PAS mobilisables à ce stade ; seule la responsabilité contractuelle de droit commun (art. 1231-1 C. civ.) s'applique.`,
      },
    ],
    deadlines: [
      {
        id: 'dl-belv-1',
        title: 'Assignation en référé-expertise (art. 145 CPC) devant le TJ de Lyon',
        dueDate: '2025-03-15',
        category: 'procédure',
        sourceDoc: 'Mise_en_demeure_SCI_Belvedere_2024-11-05.txt',
        done: false,
        notes: 'Désignation obligatoire d’un expert judiciaire près la Cour d’appel de Lyon.',
      },
      {
        id: 'dl-belv-2',
        title: 'Déclaration de sinistre dommages-ouvrage / recours décennal préventif',
        dueDate: '2025-03-30',
        category: 'procédure',
        sourceDoc: 'Rapport_Chantier_Cabinet_ArchiLyon_2024-11-20.txt',
        done: false,
        notes: 'Attention : absence de réception empêchant la mise en jeu directe de la décennale.',
      },
      {
        id: 'dl-belv-3',
        title: 'Consignation judiciaire de la situation n° 4 (32 400 € TTC)',
        dueDate: '2025-04-10',
        category: 'procédure',
        sourceDoc: 'Reponse_SARL_Moreau_Contestation_2024-11-14.txt',
        done: false,
        notes: 'Proposer la séquestration à la CARPA pour neutraliser l’exception d’inexécution.',
      },
    ],
    analysis: null,
    report: null,
    chatHistory: [],
  },
  {
    id: 'demo-travail-benali',
    reference: 'LEX-2025-021',
    title: 'M. Karim Benali c/ SAS NovaLogistique',
    domain: 'Droit du travail',
    secondaryDomains: ['Droit commercial', 'Procédure civile'],
    jurisdiction: "Conseil de prud'hommes de Paris",
    description:
      'Dossier fictif portant sur la contestation d’un licenciement pour faute grave notifié le 18 décembre 2024 et sur l’applicabilité d’une clause de non-concurrence.',
    status: 'nouveau',
    createdAt: '2025-01-22T14:00:00.000Z',
    updatedAt: '2025-02-10T10:15:00.000Z',
    isDemo: true,
    documents: [
      {
        id: 'doc-benali-1',
        name: 'Contrat_Travail_Benali_2021.txt',
        type: 'txt',
        sizeBytes: 1150,
        addedAt: '2025-01-22T14:05:00.000Z',
        category: 'contrat',
        extractedText: `CONTRAT DE TRAVAIL À DURÉE INDÉTERMINÉE — 1er SEPTEMBRE 2021
Employeur : SAS NOVALOGISTIQUE. Salarié : M. Karim BENALI, Directeur des opérations (statut Cadre, Convention collective Syntec).
Rémunération brute annuelle : 64 000 €.
Article 11 — Clause de non-concurrence : Pendant 12 mois suivant la rupture, en France métropolitaine, contrepartie financière mensuelle égale à 30 % du salaire brut moyen des 12 derniers mois. L'employeur peut renoncer à la clause par écrit dans les 15 jours suivant la notification de la rupture.`,
      },
      {
        id: 'doc-benali-2',
        name: 'Lettre_Licenciement_Faute_Grave_2024-12-18.txt',
        type: 'txt',
        sizeBytes: 980,
        addedAt: '2025-01-22T14:08:00.000Z',
        category: 'procédure',
        extractedText: `NOTIFICATION DE LICENCIEMENT POUR FAUTE GRAVE — 18 DÉCEMBRE 2024
SAS NOVALOGISTIQUE reproche à M. Karim Benali d'avoir transmis le 2 décembre 2024 une grille tarifaire interne vers sa messagerie personnelle et d'avoir refusé une mission de réorganisation.
La lettre ne comporte aucune mention de renonciation à la clause de non-concurrence.
Remise en main propre contre décharge contestée par le salarié ; courrier RAR présenté le 20 décembre 2024.`,
      },
    ],
    deadlines: [
      {
        id: 'dl-benali-1',
        title: 'Prescription contestation rupture du contrat (art. L. 1471-1 C. trav. — 12 mois)',
        dueDate: '2025-12-20',
        category: 'prescription',
        sourceDoc: 'Lettre_Licenciement_Faute_Grave_2024-12-18.txt',
        done: false,
        notes: 'À vérifier sur Légifrance selon la date exacte de notification.',
      },
    ],
    analysis: null,
    report: null,
    chatHistory: [],
  },
  {
    id: 'demo-succession-lefevre',
    reference: 'LEX-2025-009',
    title: 'Succession Lefèvre — Indivision & recel allégué',
    domain: 'Droit des successions',
    secondaryDomains: ['Droit immobilier', 'Droit civil'],
    jurisdiction: 'Tribunal judiciaire de Bordeaux',
    description:
      'Dossier fictif de partage judiciaire entre trois cohéritiers concernant un bien immobilier sis à Arcachon et des retraits bancaires effectués par procuration en 2023.',
    status: 'nouveau',
    createdAt: '2025-01-11T10:00:00.000Z',
    updatedAt: '2025-01-29T17:40:00.000Z',
    isDemo: true,
    documents: [
      {
        id: 'doc-lefevre-1',
        name: 'Note_Notaire_Actif_Successoral_2024.txt',
        type: 'txt',
        sizeBytes: 910,
        addedAt: '2025-01-11T10:05:00.000Z',
        category: 'administratif',
        extractedText: `ÉTUDE NOTARIALE ME DUVAL — NOTE PRÉLIMINAIRE DU 15 OCTOBRE 2024
Défunt : M. Henri Lefèvre, décédé le 4 mars 2024 à Bordeaux.
Héritiers réservataires : Claire, Julien et Marc Lefèvre (1/3 chacun).
Actif immobilier recensé : Villa à Arcachon estimée à 520 000 € (estimation agence).
Observation : Claire Lefèvre signale des retraits de 48 000 € sur le compte joint courant 2023 ; Marc Lefèvre déclare qu'il s'agissait de dépenses de soins et travaux à domicile sans produire encore l'ensemble des justificatifs.`,
      },
    ],
    deadlines: [],
    analysis: null,
    report: null,
    chatHistory: [],
  },
  {
    id: 'demo-divorce-huguet',
    reference: 'DOS-2026-HUGUET',
    title: 'Divorce Huguet — Procédure contentieuse & liquidation du régime matrimonial',
    domain: 'Droit de la famille & des personnes',
    secondaryDomains: ['Droit patrimonial de la famille', 'Procédure civile'],
    jurisdiction: 'Juge aux affaires familiales du Tribunal judiciaire de Nanterre',
    description:
      'Dossier d’ouverture d’une procédure de divorce contentieux (art. 237 et 251 C. civ.) à la demande de Mme Sophie Bernard épouse Huguet contre M. Alexandre Huguet. Enjeux : fixation des mesures provisoires (résidence habituelle des deux enfants mineurs Lucas 10 ans et Emma 7 ans, droit de visite et pension alimentaire de 1 200 € par enfant), jouissance du domicile conjugal à Boulogne-Billancourt évalué à 1 150 000 €, devoir de secours et liquidation du régime de communauté légale réduite aux acquêts.',
    status: 'en_analyse',
    createdAt: '2026-02-01T09:00:00.000Z',
    updatedAt: '2026-02-14T11:30:00.000Z',
    isDemo: true,
    documents: [
      {
        id: 'doc-huguet-1',
        name: 'Extrait_Acte_Mariage_Livret_Famille_Boulogne.txt',
        type: 'txt',
        sizeBytes: 1540,
        addedAt: '2026-02-01T09:15:00.000Z',
        category: 'administratif',
        extractedText: `EXTRAIT DU REGISTRE DES ACTES DE MARIAGE — VILLE DE BOULOGNE-BILLANCOURT (92)
Année 2012 — Acte n° 418
Date de célébration : 12 juin 2012.
Époux :
- Alexandre Paul HUGUET, né le 18 mars 1982 à Paris 15e, consultant / dirigeant de société.
- Sophie Hélène BERNARD, née le 9 juillet 1985 à Neuilly-sur-Seine, professeure des écoles.
Régime matrimonial : Régime légal de la communauté réduite aux acquêts, à défaut de contrat de mariage préalable à leur union (art. 1400 et suivants du Code civil).

Enfants issus de l'union :
1. Lucas HUGUET, né le 15 avril 2016 à Neuilly-sur-Seine (10 ans).
2. Emma HUGUET, née le 22 septembre 2019 à Boulogne-Billancourt (7 ans).

Domicile conjugal commun déclaré : 14, avenue des Peupliers, 92100 Boulogne-Billancourt.`,
      },
      {
        id: 'doc-huguet-2',
        name: 'Fiche_Consultation_Recueil_Faits_Mme_Huguet.txt',
        type: 'txt',
        sizeBytes: 2820,
        addedAt: '2026-02-02T14:30:00.000Z',
        category: 'preuve',
        extractedText: `CABINET DELACROIX & ASSOCIÉS — FICHE DE PREMIÈRE CONSULTATION
Date de consultation : 2 décembre 2026
Avocat référent : Me Camille Delacroix, Barreau de Paris
Cliente : Madame Sophie BERNARD épouse HUGUET
Téléphone : [À COMPLÉTER] | Email : s.bernard.huguet@fictif-mail.fr
Adversaire : Monsieur Alexandre HUGUET (Avocat adverse : [À COMPLÉTER / Non constitué])

EXPOSÉ DES FAITS RECUEILLIS AUPRÈS DE LA CLIENTE :
1. Dégradation progressive de la vie conjugale depuis 2024. Séparation de fait intervenue le 15 mai 2026, date à laquelle M. Alexandre Huguet a quitté volontairement le domicile conjugal pour s'installer dans un appartement loué à Boulogne-Billancourt.
2. Prise en charge des enfants : Depuis mai 2026, la cliente assume l'intégralité de la charge matérielle, éducative et quotidienne des deux enfants mineurs. M. Huguet n'exerce qu'un droit de visite irrégulier (un week-end sur trois en moyenne, sans régularité convenue).
3. Contribution financière actuelle : M. Huguet verse épisodiquement 400 € par mois pour les deux enfants, montant manifestement dérisoire au regard de ses facultés contributives réelles et des charges fixes des enfants (scolarité, activités, cantine, soins).
4. Patrimoine et dissimulation suspectée : La cliente soupçonne M. Huguet d'avoir constitué une société civile immobilière (SCI) avec un associé tiers en 2025 et d'avoir transféré des liquidités communes (environ 75 000 €) hors du compte joint avant son départ.
5. Demandes prioritaires de la cliente :
   - Assignation en divorce avec mesures provisoires d'urgence (art. 254 C. civ.).
   - Attribution exclusive de la jouissance du domicile conjugal (avec prise en charge de l'emprunt au titre du devoir de secours ou avance sur part de communauté).
   - Fixation de la résidence habituelle des enfants chez la mère, avec droit de visite et d'hébergement classique pour le père.
   - Pension alimentaire de 1 200 € par enfant (2 400 € / mois) + prise en charge des frais exceptionnels à 80 %.
   - Prestation compensatoire en capital à fixer après expertise financière.`,
      },
      {
        id: 'doc-huguet-3',
        name: 'Etat_Patrimonial_Charges_Ressources_Epoux.txt',
        type: 'txt',
        sizeBytes: 2310,
        addedAt: '2026-02-05T10:00:00.000Z',
        category: 'preuve',
        extractedText: `ÉTAT PATRIMONIAL ESTIMATIF COMPARATIF PROVISOIRE — DOSSIER HUGUET
Arrêté au 1er février 2026 — Pièce confidentielle cabinet

I. RESSOURCES COMPARÉES DES ÉPOUX
1. Madame Sophie BERNARD épouse HUGUET :
   - Profession : Professeure des écoles (Éducation Nationale).
   - Revenu net imposable moyen : 2 420 € / mois.
   - Prestations familiales CAF perçues : 142 € / mois.
   - Total ressources mensuelles : 2 562 €.

2. Monsieur Alexandre HUGUET :
   - Profession : Dirigeant et associé majoritaire de la SAS TechAdvisory Conseil.
   - Revenus déclarés (avis d'imposition 2025 sur revenus 2024) : 138 000 € net annuel, soit 11 500 € / mois.
   - Dividendes perçus en 2025 (selon projet de PV d'assemblée générale retrouvé) : environ 35 000 €.
   - Total ressources estimées : > 14 000 € / mois.

II. ACTIF ET PASSIF DE LA COMMUNAUTÉ
1. Bien immobilier commun :
   - Maison individuelle située 14, avenue des Peupliers à Boulogne-Billancourt (92100), acquise en 2015.
   - Valeur vénale actuelle estimée (avis agence) : 1 150 000 €.
   - Emprunt immobilier restant dû au Crédit Agricole : 342 000 € (échéance mensuelle de 2 180 €).
2. Comptes bancaires connus :
   - Compte joint BNP Paribas : solde créditeur de 4 210 €.
   - Livrets A enfants : 8 500 € chacun.
   - Compte personnel M. Huguet : solde inconnu [À RECHERCHER PAR SOMMATION / MESURE D'INSTRUCTION].
   - Parts sociales SAS TechAdvisory acquises en cours de mariage : valeur vénale à auditer.`,
      },
      {
        id: 'doc-huguet-4',
        name: 'Declaration_Honneur_Ressources_Charges_Mme_Huguet.txt',
        type: 'txt',
        sizeBytes: 1980,
        addedAt: '2026-02-08T16:00:00.000Z',
        category: 'preuve',
        extractedText: `DÉCLARATION SUR L'HONNEUR CONFORMÉMENT À L'ARTICLE 259-3 DU CODE CIVIL
Je soussignée, Madame Sophie Hélène BERNARD épouse HUGUET, certifie sur l'honneur l'exactitude des déclarations suivantes relatives à mes ressources, charges et patrimoine au 8 février 2026 :

1. REVENUS MENSUELS :
   - Traitement net mensuel : 2 420,00 €
   - Allocations familiales : 142,00 €
   - Pension ou aide perçue du conjoint : 400,00 € (irrégulier)

2. CHARGES MENSUELLES COURANTES (justificatifs joints) :
   - Part assurance habitation & taxe foncière : 280,00 € / mois
   - Électricité, eau, gaz : 240,00 € / mois
   - Assurance santé / mutuelle familiale : 165,00 € / mois
   - Cantine et garderie scolaire (Lucas et Emma) : 310,00 € / mois
   - Activités extra-scolaires enfants (musique, tennis) : 190,00 € / mois
   - Transports (Passe Navigo) : 86,40 € / mois
   - Dépenses courantes alimentaires et habillement enfants : 950,00 € / mois
   - Prêt automobile (Citroën C3) : 210,00 € / mois
   - Total charges fixes incompressibles : 2 431,40 € / mois

3. PATRIMOINE PERSONNEL PROPRE :
   - Aucun bien immobilier propre.
   - Livret de développement durable personnel : 4 150 €.

Fait à Boulogne-Billancourt, le 8 février 2026.
Signature : Sophie Bernard Huguet.`,
      },
    ],
    deadlines: [
      {
        id: 'dl-huguet-1',
        title: 'Audience d’orientation et sur mesures provisoires (art. 254 C. civ.) devant le JAF de Nanterre',
        dueDate: '2026-04-10',
        done: false,
        category: 'procédure',
      },
      {
        id: 'dl-huguet-2',
        title: 'Dépôt des conclusions récapitulatives et pièces justificatives de ressources (art. 259-3 C. civ.)',
        dueDate: '2026-03-25',
        done: false,
        category: 'procédure',
      },
    ],
    analysis: null,
    report: null,
    chatHistory: [],
  },
];
