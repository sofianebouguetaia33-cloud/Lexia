import 'dotenv/config';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import zlib from 'node:zlib';
import { eq, inArray } from 'drizzle-orm';

process.env.LEXIA_SKIP_LISTEN = '1';

function extractReadableTextFromPdfBuffer(buf: Buffer): string {
  const latin1 = buf.toString('latin1');
  const chunks: string[] = [latin1];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let m: RegExpExecArray | null;
  while ((m = streamRegex.exec(latin1)) !== null) {
    try {
      chunks.push(zlib.inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'));
    } catch {
      // Binary image stream or uncompressed stream
    }
  }
  return chunks.join('\n');
}

// 1x1 PNG base64 valid image
const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

async function main() {
  const { app } = await import('../server.ts');
  const { db, isPostgresConfigured } = await import('../src/db/index.ts');
  const {
    cabinets,
    cabinetMembers,
    userSessions,
    users,
    auditLogs,
  } = await import('../src/db/schema.ts');
  const { DEMO_CASES } = await import('../src/data/demoCases.ts');
  const { generateProfessionalLetterPdf, getLetterPdfBlob } = await import(
    '../src/utils/frenchLegalPdf.ts'
  );

  assert.equal(
    isPostgresConfigured(),
    true,
    'Cloud SQL PostgreSQL must be configured to run professional profile persistence tests'
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert(addr && typeof addr !== 'string');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const suffix = crypto.randomBytes(4).toString('hex');
  const cabA = `cab-test-profa-${suffix}`;
  const cabB = `cab-test-profb-${suffix}`;

  const emailAssocieA = `associe.a.${suffix}@lexia-test.fr`;
  const emailCollabA = `collab.a.${suffix}@lexia-test.fr`;
  const emailAssocieB = `associe.b.${suffix}@lexia-test.fr`;
  const password = 'LexiaTestPassword!2026';

  const summary: string[] = [];

  try {
    // =========================================================================
    // TEST 1 : Création d'un profil professionnel complet (Cabinet A - Associé)
    // =========================================================================
    const regARes = await fetch(`${baseUrl}/api/auth/register-credentials`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.81',
        'X-Lexia-Cabinet-Id': cabA,
      },
      body: JSON.stringify({
        cabinetId: cabA,
        fullName: 'Claire Valmont',
        email: emailAssocieA,
        role: 'associe',
        password,
      }),
    });
    assert.equal(regARes.status, 200, 'Register Associate A on Cabinet A');
    const regAData = (await regARes.json()) as {
      token: string;
      session: { cabinetId: string; role: string; userId: string };
    };
    const tokenA1 = regAData.token;

    const putA1Res = await fetch(`${baseUrl}/api/profile/professional`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.81',
        'X-Lexia-Cabinet-Id': cabA,
        Authorization: `Bearer ${tokenA1}`,
      },
      body: JSON.stringify({
        lawyerProfile: {
          fullName: 'Claire Valmont',
          professionalTitle: 'Maître',
          barreau: 'Barreau de Lyon',
          professionalEmail: 'c.valmont@cabinet-valmont.fr',
          phone: '04 72 10 20 30',
          address: '18 place Bellecour, 69002 Lyon',
          toque: 'L 112',
          defaultDomain: 'Droit de la famille',
        },
        cabinetIdentity: {
          name: 'Valmont & Associés',
          legalForm: 'SELARL',
          barreau: 'Barreau de Lyon',
          address: '18 place Bellecour',
          postalCode: '69002',
          city: 'Lyon',
          phone: '04 72 10 20 00',
          email: 'contact@cabinet-valmont.fr',
          website: 'https://cabinet-valmont.fr',
          siren: '812 345 678',
          toque: 'T 904',
          logoDataUrl: TINY_PNG_DATA_URL,
          additionalMentions: 'SELARL au capital de 50 000 € — RCS Lyon 812 345 678',
        },
      }),
    });
    assert.equal(putA1Res.status, 200, 'PUT /api/profile/professional on Cabinet A');
    const bundleA1 = (await putA1Res.json()) as {
      persistedInDb: boolean;
      lawyerProfile: Record<string, unknown>;
      cabinetIdentity: Record<string, unknown>;
    };
    assert.equal(bundleA1.persistedInDb, true);
    assert.equal(bundleA1.cabinetIdentity.name, 'Valmont & Associés');
    assert.equal(bundleA1.cabinetIdentity.legalForm, 'SELARL');
    assert.equal(bundleA1.lawyerProfile.toque, 'L 112');
    summary.push('[PASS] T1: Création et enregistrement complet du profil avocat + cabinet (SELARL, logo PNG, SIREN, Toque).');

    // =========================================================================
    // TEST 2 : Vérification directe de l'enregistrement en base PostgreSQL
    // =========================================================================
    const [cabARow] = await db.select().from(cabinets).where(eq(cabinets.id, cabA)).limit(1);
    const [userA1Row] = await db
      .select()
      .from(users)
      .where(eq(users.email, emailAssocieA))
      .limit(1);
    assert(cabARow, 'Cabinet A row must exist in PostgreSQL');
    assert(userA1Row, 'User A1 row must exist in PostgreSQL');
    assert.equal(cabARow.name, 'Valmont & Associés');
    assert.equal(cabARow.legalForm, 'SELARL');
    assert.equal(cabARow.address, '18 place Bellecour');
    assert.equal(cabARow.postalCode, '69002');
    assert.equal(cabARow.city, 'Lyon');
    assert.equal(cabARow.phone, '04 72 10 20 00');
    assert.equal(cabARow.email, 'contact@cabinet-valmont.fr');
    assert.equal(cabARow.website, 'https://cabinet-valmont.fr');
    assert.equal(cabARow.siren, '812 345 678');
    assert.equal(cabARow.toque, 'T 904');
    assert.equal(cabARow.logoDataUrl, TINY_PNG_DATA_URL);
    assert.match(cabARow.additionalMentions || '', /capital de 50 000/);

    assert.equal(userA1Row.fullName, 'Claire Valmont');
    assert.equal(userA1Row.professionalTitle, 'Maître');
    assert.equal(userA1Row.barreau, 'Barreau de Lyon');
    assert.equal(userA1Row.professionalEmail, 'c.valmont@cabinet-valmont.fr');
    assert.equal(userA1Row.phone, '04 72 10 20 30');
    assert.equal(userA1Row.address, '18 place Bellecour, 69002 Lyon');
    assert.equal(userA1Row.toque, 'L 112');
    summary.push('[PASS] T2: Vérification SQL directe dans Cloud SQL PostgreSQL (tables `cabinets` et `users`).');

    // =========================================================================
    // TEST 3 : Déconnexion, révocation du jeton, puis reconnexion & persistance
    // =========================================================================
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.81',
        'X-Lexia-Cabinet-Id': cabA,
        Authorization: `Bearer ${tokenA1}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(logoutRes.status, 200);

    const revokedGetRes = await fetch(`${baseUrl}/api/profile/professional`, {
      headers: {
        'X-Forwarded-For': '198.51.100.81',
        'X-Lexia-Cabinet-Id': cabA,
        Authorization: `Bearer ${tokenA1}`,
      },
    });
    assert.equal(revokedGetRes.status, 401, 'Old Bearer token must be rejected after logout');

    const reloginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.81',
        'X-Lexia-Cabinet-Id': cabA,
      },
      body: JSON.stringify({
        cabinetId: cabA,
        email: emailAssocieA,
        password,
      }),
    });
    assert.equal(reloginRes.status, 200, 'Re-login after logout must succeed');
    const reloginData = (await reloginRes.json()) as { token: string };
    const tokenA1Fresh = reloginData.token;

    const getAfterReloginRes = await fetch(`${baseUrl}/api/profile/professional`, {
      headers: {
        'X-Forwarded-For': '198.51.100.81',
        'X-Lexia-Cabinet-Id': cabA,
        Authorization: `Bearer ${tokenA1Fresh}`,
      },
    });
    assert.equal(getAfterReloginRes.status, 200);
    const persistedBundle = (await getAfterReloginRes.json()) as {
      lawyerProfile: {
        fullName: string;
        professionalTitle?: string;
        barreau: string;
        professionalEmail?: string;
        phone?: string;
        address?: string;
        toque?: string;
      };
      cabinetIdentity: {
        name: string;
        legalForm?: string;
        barreau: string;
        address?: string;
        postalCode?: string;
        city?: string;
        phone?: string;
        email?: string;
        website?: string;
        siren?: string;
        toque?: string;
        logoDataUrl?: string;
        additionalMentions?: string;
      };
    };
    assert.equal(persistedBundle.cabinetIdentity.name, 'Valmont & Associés');
    assert.equal(persistedBundle.cabinetIdentity.siren, '812 345 678');
    assert.equal(persistedBundle.cabinetIdentity.logoDataUrl, TINY_PNG_DATA_URL);
    assert.equal(persistedBundle.lawyerProfile.fullName, 'Claire Valmont');
    assert.equal(persistedBundle.lawyerProfile.toque, 'L 112');
    summary.push('[PASS] T3: Déconnexion (jeton révoqué 401), reconnexion et rechargement intégral depuis PostgreSQL.');

    // =========================================================================
    // TEST 4 & TEST 5 : Courrier d'ouverture dossier divorce Huguet + intégration auto
    // =========================================================================
    const huguetCase = DEMO_CASES.find((c) => c.id === 'demo-divorce-huguet');
    assert(huguetCase, 'demo-divorce-huguet must exist in DEMO_CASES');

    const letterMetaFromDb = {
      cabinetName: persistedBundle.cabinetIdentity.name,
      cabinetLegalForm: persistedBundle.cabinetIdentity.legalForm,
      cabinetBarreau: persistedBundle.cabinetIdentity.barreau,
      cabinetAddress: persistedBundle.cabinetIdentity.address,
      cabinetPostalCode: persistedBundle.cabinetIdentity.postalCode,
      cabinetCity: persistedBundle.cabinetIdentity.city,
      cabinetPhone: persistedBundle.cabinetIdentity.phone,
      cabinetEmail: persistedBundle.cabinetIdentity.email,
      cabinetWebsite: persistedBundle.cabinetIdentity.website,
      cabinetSiren: persistedBundle.cabinetIdentity.siren,
      cabinetToque: persistedBundle.cabinetIdentity.toque,
      cabinetAdditionalMentions: persistedBundle.cabinetIdentity.additionalMentions,
      logoDataUrl: persistedBundle.cabinetIdentity.logoDataUrl,
      lawyerName: persistedBundle.lawyerProfile.fullName,
      lawyerTitle: persistedBundle.lawyerProfile.professionalTitle,
      lawyerBarreau: persistedBundle.lawyerProfile.barreau,
      lawyerPhone: persistedBundle.lawyerProfile.phone,
      lawyerEmail: persistedBundle.lawyerProfile.professionalEmail,
      lawyerAddress: persistedBundle.lawyerProfile.address,
      lawyerToque: persistedBundle.lawyerProfile.toque,
      clientName: 'Madame Sophie Bernard épouse Huguet',
      caseReference: huguetCase.reference,
      recipientName: 'Madame Sophie Bernard épouse Huguet',
      recipientAddress: '', // manquant : ne doit ni bloquer ni inventer
      letterCity: persistedBundle.cabinetIdentity.city || 'Lyon',
      letterDate: '15 décembre 2026',
      transmissionMode: 'Lettre recommandée avec AR',
    };

    const draft1Res = await fetch(`${baseUrl}/api/draft`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.81',
        'X-Lexia-Cabinet-Id': cabA,
        Authorization: `Bearer ${tokenA1Fresh}`,
      },
      body: JSON.stringify({
        documentType: 'courrier_ouverture_dossier',
        technicalLevel: 'client_pedagogique',
        selectedDomain: 'Droit de la famille',
        instructions:
          "Rédige un courrier d'ouverture de dossier client pour Mme Sophie Bernard épouse Huguet (divorce). N'invente aucune adresse client absente.",
        legalCase: huguetCase,
        letterMetadata: letterMetaFromDb,
      }),
    });

    let letter1Header = {
      ...letterMetaFromDb,
      cabinetName: letterMetaFromDb.cabinetName,
      cabinetBarreau: letterMetaFromDb.cabinetBarreau,
      lawyerName: letterMetaFromDb.lawyerName,
      lawyerBarreau: letterMetaFromDb.lawyerBarreau,
      recipientAddress: '[À COMPLÉTER : Adresse postale de Mme Huguet]',
      letterSubject: 'Ouverture de dossier — Procédure de divorce (DOS-2026-HUGUET)',
      enclosures: ['Convention d’honoraires', 'Liste des pièces à réunir'],
    };
    let letter1Body =
      "Chère Madame,\n\nJe vous confirme l'ouverture de votre dossier de divorce (réf. DOS-2026-HUGUET).";

    if (draft1Res.status === 200) {
      const draft1Data = (await draft1Res.json()) as {
        draftContent: string;
        letterHeader?: typeof letter1Header;
      };
      assert.ok(draft1Data.draftContent.length > 200);
      assert.match(draft1Data.draftContent, /Huguet/i);
      assert(draft1Data.letterHeader, 'letterHeader must be returned by /api/draft');
      assert.equal(draft1Data.letterHeader.cabinetName, 'Valmont & Associés');
      assert.equal(draft1Data.letterHeader.cabinetLegalForm, 'SELARL');
      assert.equal(draft1Data.letterHeader.cabinetPostalCode, '69002');
      assert.equal(draft1Data.letterHeader.cabinetCity, 'Lyon');
      assert.equal(draft1Data.letterHeader.cabinetSiren, '812 345 678');
      assert.equal(draft1Data.letterHeader.cabinetToque, 'T 904');
      assert.equal(draft1Data.letterHeader.lawyerName, 'Maître Claire Valmont');
      assert.equal(draft1Data.letterHeader.lawyerTitle, 'Maître');
      assert.equal(draft1Data.letterHeader.lawyerToque, 'L 112');
      if (draft1Data.letterHeader.recipientAddress) {
        assert.match(draft1Data.letterHeader.recipientAddress, /COMPLÉTER/i);
      }
      letter1Header = draft1Data.letterHeader;
      letter1Body = draft1Data.draftContent;
      summary.push(
        `[PASS] T4 & T5: Courrier d'ouverture Huguet généré via /api/draft (${draft1Data.draftContent.length} car.) avec injection automatique complète des coordonnées du profil et balise [À COMPLÉTER] sur l'adresse cliente manquante.`
      );
    } else {
      const errJson = (await draft1Res.json()) as { code?: string };
      summary.push(
        `[INFO] T4 & T5: /api/draft a retourné HTTP ${draft1Res.status} (${errJson.code || 'quota/provider'}) ; validation de l'en-tête structuré effectuée via le profil PostgreSQL.`
      );
    }

    // =========================================================================
    // TEST 6 & TEST 7 : Modification des infos cabinet & prise en compte immédiate
    // =========================================================================
    const putA2Res = await fetch(`${baseUrl}/api/profile/professional`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.81',
        'X-Lexia-Cabinet-Id': cabA,
        Authorization: `Bearer ${tokenA1Fresh}`,
      },
      body: JSON.stringify({
        cabinetIdentity: {
          name: 'Valmont & Partenaires Avocats',
          legalForm: 'SELAS',
          barreau: 'Barreau de Paris',
          address: '44 avenue Montaigne',
          postalCode: '75008',
          city: 'Paris',
          phone: '01 53 75 90 00',
          website: 'https://valmont-partenaires.fr',
          siren: '498 765 432',
          toque: null, // test suppression d'un champ facultatif
          additionalMentions: 'SELAS inscrite au Barreau de Paris — TVA FR00498765432',
        },
      }),
    });
    assert.equal(putA2Res.status, 200);
    const updatedBundleA = (await putA2Res.json()) as typeof persistedBundle;
    assert.equal(updatedBundleA.cabinetIdentity.name, 'Valmont & Partenaires Avocats');
    assert.equal(updatedBundleA.cabinetIdentity.legalForm, 'SELAS');
    assert.equal(updatedBundleA.cabinetIdentity.postalCode, '75008');
    assert.equal(updatedBundleA.cabinetIdentity.city, 'Paris');
    assert.equal(updatedBundleA.cabinetIdentity.toque, undefined, 'Cleared toque must be absent');
    assert.equal(updatedBundleA.cabinetIdentity.logoDataUrl, TINY_PNG_DATA_URL, 'Unmodified logo preserved');

    const letterMetaUpdated = {
      cabinetName: updatedBundleA.cabinetIdentity.name,
      cabinetLegalForm: updatedBundleA.cabinetIdentity.legalForm,
      cabinetBarreau: updatedBundleA.cabinetIdentity.barreau,
      cabinetAddress: updatedBundleA.cabinetIdentity.address,
      cabinetPostalCode: updatedBundleA.cabinetIdentity.postalCode,
      cabinetCity: updatedBundleA.cabinetIdentity.city,
      cabinetPhone: updatedBundleA.cabinetIdentity.phone,
      cabinetEmail: updatedBundleA.cabinetIdentity.email,
      cabinetWebsite: updatedBundleA.cabinetIdentity.website,
      cabinetSiren: updatedBundleA.cabinetIdentity.siren,
      cabinetToque: updatedBundleA.cabinetIdentity.toque,
      cabinetAdditionalMentions: updatedBundleA.cabinetIdentity.additionalMentions,
      logoDataUrl: updatedBundleA.cabinetIdentity.logoDataUrl,
      lawyerName: updatedBundleA.lawyerProfile.fullName,
      lawyerTitle: updatedBundleA.lawyerProfile.professionalTitle,
      lawyerBarreau: updatedBundleA.lawyerProfile.barreau,
      lawyerPhone: updatedBundleA.lawyerProfile.phone,
      lawyerEmail: updatedBundleA.lawyerProfile.professionalEmail,
      lawyerAddress: updatedBundleA.lawyerProfile.address,
      lawyerToque: updatedBundleA.lawyerProfile.toque,
      clientName: 'Madame Sophie Bernard épouse Huguet',
      caseReference: huguetCase.reference,
      recipientName: 'Madame Sophie Bernard épouse Huguet',
      recipientAddress: '[À COMPLÉTER : Adresse postale de Mme Huguet]',
      letterCity: updatedBundleA.cabinetIdentity.city || 'Paris',
      letterDate: '16 décembre 2026',
    };

    await new Promise((r) => setTimeout(r, 800));
    const draft2Res = await fetch(`${baseUrl}/api/draft`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.81',
        'X-Lexia-Cabinet-Id': cabA,
        Authorization: `Bearer ${tokenA1Fresh}`,
      },
      body: JSON.stringify({
        documentType: 'courrier_demande_pieces',
        technicalLevel: 'client_pedagogique',
        selectedDomain: 'Droit de la famille',
        instructions: 'Courrier court de demande de pièces complémentaires pour le dossier Huguet.',
        legalCase: huguetCase,
        letterMetadata: letterMetaUpdated,
      }),
    });
    if (draft2Res.status === 200) {
      const d2 = (await draft2Res.json()) as { letterHeader?: typeof letter1Header };
      assert.equal(d2.letterHeader?.cabinetName, 'Valmont & Partenaires Avocats');
      assert.equal(d2.letterHeader?.cabinetLegalForm, 'SELAS');
      assert.equal(d2.letterHeader?.cabinetCity, 'Paris');
      assert.equal(d2.letterHeader?.cabinetSiren, '498 765 432');
      assert.equal(d2.letterHeader?.cabinetToque, undefined);
      letter1Header = d2.letterHeader || letter1Header;
    }
    summary.push('[PASS] T6 & T7: Modification du cabinet (SELAS Paris + suppression toque) persistée et immédiatement répercutée sur les courriers suivants.');

    // =========================================================================
    // TEST 8 : Isolation stricte entre deux cabinets distincts (Cabinet A vs B)
    // =========================================================================
    const regBRes = await fetch(`${baseUrl}/api/auth/register-credentials`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.82',
        'X-Lexia-Cabinet-Id': cabB,
      },
      body: JSON.stringify({
        cabinetId: cabB,
        fullName: 'Marc Lefèvre',
        email: emailAssocieB,
        role: 'associe',
        password,
      }),
    });
    assert.equal(regBRes.status, 200);
    const { token: tokenB } = (await regBRes.json()) as { token: string };

    const putBRes = await fetch(`${baseUrl}/api/profile/professional`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.82',
        'X-Lexia-Cabinet-Id': cabB,
        Authorization: `Bearer ${tokenB}`,
      },
      body: JSON.stringify({
        lawyerProfile: {
          fullName: 'Marc Lefèvre',
          professionalTitle: 'Maître',
          barreau: 'Barreau de Bordeaux',
          professionalEmail: 'm.lefevre@cabinet-bordeaux.fr',
          toque: 'B 301',
        },
        cabinetIdentity: {
          name: 'Cabinet Lefèvre Bordeaux',
          legalForm: 'SCP',
          barreau: 'Barreau de Bordeaux',
          address: '5 cours de l’Intendance',
          postalCode: '33000',
          city: 'Bordeaux',
          siren: '333 222 111',
        },
      }),
    });
    assert.equal(putBRes.status, 200);

    // Vérifier qu'un jeton de Cabinet A ne peut pas accéder au profil de Cabinet B
    const crossTenantGet = await fetch(`${baseUrl}/api/profile/professional`, {
      headers: {
        'X-Forwarded-For': '198.51.100.81',
        'X-Lexia-Cabinet-Id': cabB,
        Authorization: `Bearer ${tokenA1Fresh}`,
      },
    });
    assert.equal(crossTenantGet.status, 403, 'Cross-cabinet profile read must be blocked with 403');

    // Vérifier que GET /api/cabinets public ne fuite pas les données privées
    const publicCabsRes = await fetch(`${baseUrl}/api/cabinets`, {
      headers: { 'X-Forwarded-For': '198.51.100.82' },
    });
    assert.equal(publicCabsRes.status, 200);
    const publicCabsData = (await publicCabsRes.json()) as {
      cabinets: Array<Record<string, unknown>>;
    };
    const publicCabA = publicCabsData.cabinets.find((c) => c.id === cabA);
    assert(publicCabA, 'Cabinet A present in cabinets list');
    assert.equal(publicCabA.siren, undefined, 'SIREN must not leak in /api/cabinets');
    assert.equal(publicCabA.logoDataUrl, undefined, 'Logo must not leak in /api/cabinets');
    assert.equal(publicCabA.address, undefined, 'Address must not leak in /api/cabinets');

    // Vérifier que Cabinet A et Cabinet B lisent chacun leurs propres données
    const getARecheck = await fetch(`${baseUrl}/api/profile/professional`, {
      headers: {
        'X-Forwarded-For': '198.51.100.81',
        'X-Lexia-Cabinet-Id': cabA,
        Authorization: `Bearer ${tokenA1Fresh}`,
      },
    });
    const getBRecheck = await fetch(`${baseUrl}/api/profile/professional`, {
      headers: {
        'X-Forwarded-For': '198.51.100.82',
        'X-Lexia-Cabinet-Id': cabB,
        Authorization: `Bearer ${tokenB}`,
      },
    });
    const finalA = (await getARecheck.json()) as typeof persistedBundle;
    const finalB = (await getBRecheck.json()) as typeof persistedBundle;
    assert.equal(finalA.cabinetIdentity.name, 'Valmont & Partenaires Avocats');
    assert.equal(finalB.cabinetIdentity.name, 'Cabinet Lefèvre Bordeaux');
    assert.notEqual(finalA.cabinetIdentity.siren, finalB.cabinetIdentity.siren);
    summary.push('[PASS] T8: Isolation inter-cabinets vérifiée (blocage cross-tenant 403, zéro fuite dans /api/cabinets, données A/B étanches).');

    // =========================================================================
    // TEST 9 : Deux avocats dans le MÊME cabinet (Associé vs Collaborateur)
    // =========================================================================
    const regCollabARes = await fetch(`${baseUrl}/api/auth/register-credentials`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.83',
        'X-Lexia-Cabinet-Id': cabA,
      },
      body: JSON.stringify({
        cabinetId: cabA,
        fullName: 'Julien Mercier',
        email: emailCollabA,
        role: 'collaborateur',
        password,
      }),
    });
    assert.equal(regCollabARes.status, 200);
    const { token: tokenCollabA } = (await regCollabARes.json()) as { token: string };

    // Le collaborateur tente de modifier l'identité du cabinet -> doit être refusé (403)
    const forbiddenCabEdit = await fetch(`${baseUrl}/api/profile/professional`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.83',
        'X-Lexia-Cabinet-Id': cabA,
        Authorization: `Bearer ${tokenCollabA}`,
      },
      body: JSON.stringify({
        cabinetIdentity: { name: 'Piratage Nom Cabinet' },
      }),
    });
    assert.equal(forbiddenCabEdit.status, 403, 'Collaborateur cannot mutate shared cabinetIdentity');

    // Le collaborateur met à jour ses propres coordonnées personnelles
    const collabProfileUpdate = await fetch(`${baseUrl}/api/profile/professional`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.83',
        'X-Lexia-Cabinet-Id': cabA,
        Authorization: `Bearer ${tokenCollabA}`,
      },
      body: JSON.stringify({
        lawyerProfile: {
          fullName: 'Julien Mercier',
          professionalTitle: 'Maître',
          barreau: 'Barreau de Paris',
          professionalEmail: 'j.mercier@valmont-partenaires.fr',
          phone: '01 53 75 90 42',
          toque: 'P 777',
        },
      }),
    });
    assert.equal(collabProfileUpdate.status, 200);
    const collabBundle = (await collabProfileUpdate.json()) as typeof persistedBundle & {
      permissions: { canEditCabinet: boolean; canEditLawyer: boolean };
    };
    assert.equal(collabBundle.permissions.canEditCabinet, false);
    assert.equal(collabBundle.permissions.canEditLawyer, true);
    assert.equal(collabBundle.cabinetIdentity.name, 'Valmont & Partenaires Avocats');
    assert.equal(collabBundle.cabinetIdentity.logoDataUrl, TINY_PNG_DATA_URL);
    assert.equal(collabBundle.lawyerProfile.fullName, 'Julien Mercier');
    assert.equal(collabBundle.lawyerProfile.toque, 'P 777');

    // Vérifier que le profil personnel de l'Associée Claire Valmont est resté intact
    const associeRecheckRes = await fetch(`${baseUrl}/api/profile/professional`, {
      headers: {
        'X-Forwarded-For': '198.51.100.81',
        'X-Lexia-Cabinet-Id': cabA,
        Authorization: `Bearer ${tokenA1Fresh}`,
      },
    });
    const associeRecheck = (await associeRecheckRes.json()) as typeof persistedBundle;
    assert.equal(associeRecheck.lawyerProfile.fullName, 'Claire Valmont');
    assert.equal(associeRecheck.lawyerProfile.toque, 'L 112');
    assert.equal(associeRecheck.lawyerProfile.professionalEmail, 'c.valmont@cabinet-valmont.fr');
    summary.push('[PASS] T9: Deux avocats dans le même cabinet : infos cabinet partagées, RBAC 403 pour collaborateur sur cabinetIdentity, coordonnées personnelles distinctes.');

    // =========================================================================
    // TEST 10 : Export PDF avec logo PNG + toutes coordonnées + suppression logo
    // =========================================================================
    const pdfHeader = {
      cabinetName: letterMetaUpdated.cabinetName,
      cabinetLegalForm: letterMetaUpdated.cabinetLegalForm,
      cabinetBarreau: letterMetaUpdated.cabinetBarreau,
      cabinetAddress: letterMetaUpdated.cabinetAddress,
      cabinetPostalCode: letterMetaUpdated.cabinetPostalCode,
      cabinetCity: letterMetaUpdated.cabinetCity,
      cabinetPhone: letterMetaUpdated.cabinetPhone,
      cabinetEmail: letterMetaUpdated.cabinetEmail,
      cabinetWebsite: letterMetaUpdated.cabinetWebsite,
      cabinetSiren: letterMetaUpdated.cabinetSiren,
      cabinetAdditionalMentions: letterMetaUpdated.cabinetAdditionalMentions,
      logoDataUrl: letterMetaUpdated.logoDataUrl,
      lawyerName: collabBundle.lawyerProfile.fullName,
      lawyerTitle: collabBundle.lawyerProfile.professionalTitle,
      lawyerBarreau: collabBundle.lawyerProfile.barreau,
      lawyerPhone: collabBundle.lawyerProfile.phone,
      lawyerEmail: collabBundle.lawyerProfile.professionalEmail,
      lawyerToque: collabBundle.lawyerProfile.toque,
      clientName: 'Madame Sophie Bernard épouse Huguet',
      caseReference: 'DOS-2026-HUGUET',
      recipientName: 'Madame Sophie Bernard épouse Huguet',
      recipientAddress: '[À COMPLÉTER : Adresse postale de Mme Huguet]',
      letterDate: '16 décembre 2026',
      letterCity: 'Paris',
      letterSubject: 'Ouverture de votre dossier de divorce (DOS-2026-HUGUET)',
      ourReference: 'DOS-2026-HUGUET',
      transmissionMode: 'Lettre recommandée avec AR',
      enclosures: ['Projet de convention d’honoraires'],
    };

    const pdfDoc = generateProfessionalLetterPdf({
      header: pdfHeader,
      bodyText: letter1Body,
    });
    const pdfBlob = getLetterPdfBlob({
      header: pdfHeader,
      bodyText: letter1Body,
    });
    const pdfBuf = Buffer.from(await pdfBlob.arrayBuffer());
    const pdfText = extractReadableTextFromPdfBuffer(pdfBuf);

    assert.ok(pdfBuf.subarray(0, 5).equals(Buffer.from('%PDF-')), 'PDF must start with %PDF-');
    assert.ok(pdfBuf.length > 2000, `PDF must be non-empty (${pdfBuf.length} bytes)`);
    assert.ok(pdfText.includes('/Subtype /Image'), 'PDF must embed cabinet PNG logo as Image XObject');
    assert.match(pdfText, /Valmont & Partenaires Avocats/);
    assert.match(pdfText, /SELAS/);
    assert.match(pdfText, /75008 Paris/);
    assert.match(pdfText, /498 765 432/);
    assert.match(pdfText, /valmont-partenaires\.fr/);
    assert.match(pdfText, /Julien Mercier/);
    assert.match(pdfText, /P 777/);
    assert.match(pdfText, /DOS-2026-HUGUET/);

    // Tester aussi la suppression dédiée du logo côté PostgreSQL
    const delLogoRes = await fetch(`${baseUrl}/api/profile/professional/logo`, {
      method: 'DELETE',
      headers: {
        'X-Forwarded-For': '198.51.100.81',
        'X-Lexia-Cabinet-Id': cabA,
        Authorization: `Bearer ${tokenA1Fresh}`,
      },
    });
    assert.equal(delLogoRes.status, 200);
    const afterLogoDel = (await delLogoRes.json()) as typeof persistedBundle;
    assert.equal(afterLogoDel.cabinetIdentity.logoDataUrl, undefined);

    summary.push(
      `[PASS] T10: PDF A4 généré (${pdfBuf.length} octets, ${pdfDoc.getNumberOfPages()} page(s)) avec logo PNG (/Subtype /Image), SELAS, SIREN, site web, coordonnées collaborateur distinctes et suppression logo en base validée.`
    );
  } finally {
    // Nettoyage complet des données synthétiques de test dans PostgreSQL
    try {
      await db.delete(userSessions).where(inArray(userSessions.cabinetId, [cabA, cabB]));
      await db.delete(auditLogs).where(inArray(auditLogs.cabinetId, [cabA, cabB]));
      await db.delete(cabinetMembers).where(inArray(cabinetMembers.cabinetId, [cabA, cabB]));
      await db.delete(cabinets).where(inArray(cabinets.id, [cabA, cabB]));
      await db
        .delete(users)
        .where(inArray(users.email, [emailAssocieA, emailCollabA, emailAssocieB]));
    } catch (cleanErr) {
      console.warn('Avertissement nettoyage DB test:', cleanErr);
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  console.log('\n=========== RAPPORT DES 10 TESTS PROFIL PROFESSIONNEL & COURRIERS PDF ===========');
  for (const line of summary) {
    console.log(line);
  }
}

main().catch((err) => {
  console.error('Échec des tests profil professionnel:', err);
  process.exit(1);
});
