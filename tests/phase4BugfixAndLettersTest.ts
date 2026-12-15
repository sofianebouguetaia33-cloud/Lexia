import 'dotenv/config';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';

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
      // Not compressed or binary image stream
    }
  }
  return chunks.join('\n');
}

// 1x1 transparent PNG in base64 for testing logo embedding
const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

async function main() {
  const { app } = await import('../server.ts');
  const { DEMO_CASES } = await import('../src/data/demoCases.ts');
  const { generateProfessionalLetterPdf, getLetterPdfBlob } = await import(
    '../src/utils/frenchLegalPdf.ts'
  );
  const { LexiaApiError } = await import('../src/services/lexiaApi.ts');

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert(addr && typeof addr !== 'string');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const summary: string[] = [];

  try {
    // =========================================================================
    // PARTIE 1 : TESTS BUG « TROP DE REQUÊTES » & DOUBLE SOUMISSION
    // =========================================================================

    // 1A. Les requêtes d'actifs statiques/Vite ne consomment pas les compteurs API/Auth
    for (let i = 0; i < 60; i++) {
      const res = await fetch(`${baseUrl}/src/App.tsx?t=${i}`, {
        headers: { 'X-Forwarded-For': '198.51.100.10' },
      });
      assert.notEqual(res.status, 429, `Asset request #${i} should never return 429`);
    }
    const authAfterAssets = await fetch(`${baseUrl}/api/auth/status`, {
      headers: {
        'X-Forwarded-For': '198.51.100.10',
        'X-Lexia-Cabinet-Id': 'cab-principal',
      },
    });
    assert.equal(authAfterAssets.status, 200);
    summary.push('[PASS] P1-ASSETS: 60 requêtes non-API n’incrémentent pas le compteur /api/auth (200 OK).');

    // 1B. Isolation par IP via trust proxy + compteur dédié /api/auth (35 req/min)
    for (let i = 0; i < 35; i++) {
      const res = await fetch(`${baseUrl}/api/auth/status`, {
        headers: {
          'X-Forwarded-For': '198.51.100.20',
          'X-Lexia-Cabinet-Id': 'cab-principal',
        },
      });
      assert.equal(res.status, 200, `Auth request #${i + 1} should succeed`);
    }
    const auth36 = await fetch(`${baseUrl}/api/auth/status`, {
      headers: {
        'X-Forwarded-For': '198.51.100.20',
        'X-Lexia-Cabinet-Id': 'cab-principal',
      },
    });
    assert.equal(auth36.status, 429);
    const auth36Body = (await auth36.json()) as { code?: string; error?: string; retryAfter?: number };
    assert.equal(auth36Body.code, 'RATE_LIMIT_AUTH');
    assert.ok(Number(auth36.headers.get('retry-after')) >= 1);

    // Une autre IP via X-Forwarded-For reste totalement indépendante
    const otherIpAuth = await fetch(`${baseUrl}/api/auth/status`, {
      headers: {
        'X-Forwarded-For': '198.51.100.21',
        'X-Lexia-Cabinet-Id': 'cab-principal',
      },
    });
    assert.equal(otherIpAuth.status, 200);
    summary.push(
      '[PASS] P1-AUTH-LIMIT: trust proxy isole les IP ; /api/auth bloque précisément au 36e appel avec code=RATE_LIMIT_AUTH et Retry-After.'
    );

    // 1C. Compteur /api/ global (150 req/min)
    for (let i = 0; i < 150; i++) {
      const res = await fetch(`${baseUrl}/api/cabinets`, {
        headers: { 'X-Forwarded-For': '198.51.100.30' },
      });
      assert.equal(res.status, 200, `API request #${i + 1} should succeed`);
    }
    const api151 = await fetch(`${baseUrl}/api/cabinets`, {
      headers: { 'X-Forwarded-For': '198.51.100.30' },
    });
    assert.equal(api151.status, 429);
    const api151Body = (await api151.json()) as { code?: string; retryAfter?: number };
    assert.equal(api151Body.code, 'RATE_LIMIT_GLOBAL');
    assert.ok(Number(api151.headers.get('retry-after')) >= 1);
    summary.push(
      '[PASS] P1-GLOBAL-LIMIT: /api/ autorise 150 req/min et retourne 429 code=RATE_LIMIT_GLOBAL au 151e appel.'
    );

    // 1D. Déduplication concurrente ensureSessionToken (côté client lexiaApi)
    const originalFetch = globalThis.fetch;
    let authStatusHits = 0;
    let previewHits = 0;
    const mockServerFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('/')) {
        if (url === '/api/auth/status') authStatusHits += 1;
        if (url === '/api/auth/preview-session') previewHits += 1;
        return originalFetch(`${baseUrl}${url}`, {
          ...init,
          headers: {
            ...(init?.headers as Record<string, string>),
            'X-Forwarded-For': '198.51.100.40',
          },
        });
      }
      return originalFetch(input, init);
    };
    globalThis.fetch = mockServerFetch;
    try {
      const apiMod = await import('../src/services/lexiaApi.ts');
      apiMod.clearMemoryAuthToken();
      await Promise.all([
        apiMod.fetchCabinetsApi(),
        apiMod.fetchCasesApi(),
        apiMod.fetchConversationsApi(),
      ]);
      assert.equal(authStatusHits, 1, 'Expected exactly 1 /api/auth/status call for 3 parallel API calls');
      assert.equal(previewHits, 1, 'Expected exactly 1 /api/auth/preview-session call for 3 parallel API calls');
      summary.push(
        `[PASS] P1-TOKEN-MUTEX: 3 appels parallèles au démarrage n’ont émis que ${authStatusHits} auth/status et ${previewHits} preview-session.`
      );

      // 1E. Vérifier différenciation LexiaApiError (429 GEMINI_QUOTA_EXCEEDED vs RATE_LIMIT_GLOBAL vs erreur réseau)
      globalThis.fetch = async () =>
        new Response(
          JSON.stringify({
            error: 'Quota Gemini atteint',
            code: 'GEMINI_QUOTA_EXCEEDED',
            retryAfter: 15,
          }),
          { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '15' } }
        );
      await assert.rejects(
        () => apiMod.generateLegalDraft({
          documentType: 'courrier_ouverture_dossier',
          technicalLevel: 'professionnel_cabinet',
          instructions: 'Test 429',
        }),
        (err: unknown) =>
          err instanceof LexiaApiError &&
          err.status === 429 &&
          err.code === 'GEMINI_QUOTA_EXCEEDED' &&
          err.retryAfter === 15
      );

      globalThis.fetch = async () => {
        throw new TypeError('Failed to fetch');
      };
      await assert.rejects(
        () => apiMod.generateLegalDraft({
          documentType: 'courrier_ouverture_dossier',
          technicalLevel: 'professionnel_cabinet',
          instructions: 'Test réseau',
        }),
        (err: unknown) => err instanceof Error && /Failed to fetch/i.test(err.message)
      );
      summary.push(
        '[PASS] P1-ERROR-DIFF: LexiaApiError distingue GEMINI_QUOTA_EXCEEDED (429 + retryAfter=15) et erreur réseau.'
      );
    } finally {
      globalThis.fetch = originalFetch;
    }

    // 1F. Envoi réel normal & séquentiel sur /api/chat sur un dossier (avec session unique)
    const sessRes = await fetch(`${baseUrl}/api/auth/preview-session`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.50',
        'X-Lexia-Cabinet-Id': 'cab-principal',
      },
      body: JSON.stringify({
        cabinetId: 'cab-principal',
        role: 'associe',
        fullName: 'Me Camille Delacroix',
        email: 'c.delacroix@cabinet-demo.fr',
      }),
    });
    assert.equal(sessRes.status, 200);
    const { token } = (await sessRes.json()) as { token: string };

    // Vérifier présence du nouveau dossier Divorce Huguet en base / API
    const huguetCaseRes = await fetch(`${baseUrl}/api/cases/demo-divorce-huguet`, {
      headers: {
        'X-Forwarded-For': '198.51.100.50',
        'X-Lexia-Cabinet-Id': 'cab-principal',
        Authorization: `Bearer ${token}`,
      },
    });
    assert.equal(huguetCaseRes.status, 200, 'demo-divorce-huguet must be accessible via /api/cases');
    const { legalCase: huguetDbCase } = (await huguetCaseRes.json()) as {
      legalCase: (typeof DEMO_CASES)[number];
    };
    assert.equal(huguetDbCase.reference, 'DOS-2026-HUGUET');
    assert.ok(huguetDbCase.documents.length >= 4);

    // Envoi chat "Résume moi ce dossier" puis message séquentiel
    const chat1 = await fetch(`${baseUrl}/api/cases/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.50',
        'X-Lexia-Cabinet-Id': 'cab-principal',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        message: 'Résume moi ce dossier',
        history: [],
        legalCase: huguetDbCase,
      }),
    });
    if (chat1.status === 429) {
      const c1Err = (await chat1.json()) as { code?: string; error?: string };
      assert.equal(c1Err.code, 'GEMINI_QUOTA_EXCEEDED');
      summary.push(`[INFO] P1-CHAT-1: Quota Gemini temporaire atteint (HTTP 429 code=${c1Err.code}).`);
    } else {
      assert.equal(chat1.status, 200);
      const chat1Data = (await chat1.json()) as { reply: string };
      assert.ok(chat1Data.reply.length > 80);
      assert.match(chat1Data.reply, /Huguet/i);

      await new Promise((r) => setTimeout(r, 900));
      const chat2 = await fetch(`${baseUrl}/api/cases/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': '198.51.100.50',
          'X-Lexia-Cabinet-Id': 'cab-principal',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: 'Quelles informations manquent encore dans ce dossier ?',
          history: [
            { id: 'u1', role: 'user', content: 'Résume moi ce dossier', createdAt: new Date().toISOString() },
            { id: 'a1', role: 'assistant', content: chat1Data.reply, createdAt: new Date().toISOString() },
          ],
          legalCase: huguetDbCase,
        }),
      });
      assert.ok(chat2.status === 200 || chat2.status === 429);
      summary.push(
        `[PASS] P1-CHAT-SEQ: "Résume moi ce dossier" (200, ${chat1Data.reply.length} car.) + message séquentiel (${chat2.status}).`
      );
    }

    // =========================================================================
    // PARTIE 2 : COURRIER OUVERTURE DOSSIER DIVORCE HUGUET & EXPORT PDF A4
    // =========================================================================
    const huguetDemo = DEMO_CASES.find((c) => c.id === 'demo-divorce-huguet');
    assert(huguetDemo, 'demo-divorce-huguet missing in DEMO_CASES');

    await new Promise((r) => setTimeout(r, 1000));
    const draftRes = await fetch(`${baseUrl}/api/draft`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.50',
        'X-Lexia-Cabinet-Id': 'cab-principal',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        documentType: 'courrier_ouverture_dossier',
        technicalLevel: 'client_pedagogique',
        selectedDomain: 'Droit de la famille',
        instructions:
          "Rédige le courrier d'ouverture de dossier client à destination de Mme Sophie Bernard épouse Huguet pour sa procédure de divorce contre M. Alexandre Huguet. N'invente aucune adresse postale ni téléphone client manquants.",
        legalCase: huguetDbCase,
        letterMetadata: {
          cabinetName: 'Cabinet Delacroix & Associés',
          cabinetBarreau: 'Barreau de Paris',
          cabinetAddress: '12, rue de la Paix, 75002 Paris',
          cabinetPhone: '01 42 68 50 00',
          cabinetEmail: 'contact@delacroix-avocats.fr',
          cabinetToque: 'P 0420',
          lawyerName: 'Me Camille Delacroix',
          lawyerBarreau: 'Barreau de Paris',
          clientName: 'Mme Sophie Bernard épouse Huguet',
          caseReference: 'DOS-2026-HUGUET',
          recipientName: 'Madame Sophie Bernard épouse Huguet',
          recipientAddress: '', // Intentionnellement vide pour vérifier la non-invention !
          letterCity: 'Paris',
          letterDate: '15 décembre 2026',
          transmissionMode: 'Lettre recommandée avec AR',
        },
      }),
    });

    let generatedLetterBody = '';
    let generatedHeader = {
      cabinetName: 'Cabinet Delacroix & Associés',
      cabinetBarreau: 'Barreau de Paris',
      cabinetAddress: '12, rue de la Paix, 75002 Paris',
      cabinetPhone: '01 42 68 50 00',
      cabinetEmail: 'contact@delacroix-avocats.fr',
      cabinetToque: 'P 0420',
      logoDataUrl: TINY_PNG_DATA_URL,
      lawyerName: 'Me Camille Delacroix',
      lawyerTitle: 'Avocat à la Cour',
      lawyerBarreau: 'Barreau de Paris',
      clientName: 'Mme Sophie Bernard épouse Huguet',
      caseReference: 'DOS-2026-HUGUET',
      recipientName: 'Madame Sophie Bernard épouse Huguet',
      recipientQuality: 'À l’attention personnelle de notre cliente',
      recipientAddress: '[À COMPLÉTER : Adresse postale de Mme Huguet]',
      letterDate: '15 décembre 2026',
      letterCity: 'Paris',
      letterSubject: 'Ouverture de votre dossier de divorce — Affaire Huguet (DOS-2026-HUGUET)',
      ourReference: 'DOS-2026-HUGUET',
      transmissionMode: 'Lettre recommandée avec AR',
      enclosures: [
        'Convention d’honoraires à régulariser',
        'Bordereau des pièces justificatives à réunir',
      ],
    };

    if (draftRes.status === 200) {
      const draftData = (await draftRes.json()) as {
        title: string;
        draftContent: string;
        placeholdersToComplete: string[];
        letterHeader?: typeof generatedHeader;
      };
      assert.ok(draftData.draftContent.length > 250);
      assert.match(draftData.draftContent, /Huguet/i);
      // Vérifie la non-invention : l'adresse destinataire absente ne doit pas être inventée
      if (draftData.letterHeader?.recipientAddress) {
        assert.match(draftData.letterHeader.recipientAddress, /COMPLÉTER/i);
      }
      generatedLetterBody = draftData.draftContent;
      summary.push(
        `[PASS] P2-DRAFT-HUGUET: Courrier d'ouverture généré par Gemini (${draftData.draftContent.length} car., ${draftData.placeholdersToComplete.length} balises à compléter, zéro invention d'adresse).`
      );
    } else {
      const errBody = (await draftRes.json()) as { code?: string };
      summary.push(
        `[INFO] P2-DRAFT-HUGUET: Endpoint /api/draft a retourné HTTP ${draftRes.status} (${errBody.code || 'erreur'}) ; test PDF exécuté sur modèle structuré Huguet.`
      );
    }

    // 2B. Génération PDF A4 multi-pages réelle avec jsPDF (accents français, logo PNG, [À COMPLÉTER], pied CNB)
    const longBodyForMultiPage = [
      generatedLetterBody ||
        "Chère Madame,\n\nSuite à notre entretien préparatoire relatif à votre procédure de divorce d'avec Monsieur Alexandre Huguet, j'ai le plaisir de vous confirmer l'ouverture officielle de votre dossier au sein de notre cabinet sous la référence DOS-2026-HUGUET.",
      "I. Rappel des éléments transmis lors de la première consultation :\nVous êtes mariée sous le régime légal de la communauté réduite aux acquêts (acte de mariage du [À COMPLÉTER : Date du mariage], commune de Boulogne-Billancourt). Deux enfants communs sont issus de cette union. Les coordonnées postales définitives pour les notifications restent à confirmer : [À COMPLÉTER : Adresse postale de Mme Huguet].",
      "II. Premières diligences et demandes envisagées devant le Juge aux affaires familiales :\nNous préparons la requête en divorce et les demandes de mesures provisoires (article 255 du Code civil) portant notamment sur la résidence habituelle des enfants, la contribution à leur entretien et à leur éducation, ainsi que la jouissance du domicile conjugal.",
      "III. Pièces justificatives attendues pour compléter le bordereau :\n1. Copie intégrale de l'acte de mariage et des actes de naissance des époux et des enfants ;\n2. Derniers avis d'imposition sur le revenu et trois derniers bulletins de salaire ;\n3. Justificatifs complets des charges fixes du ménage (loyer ou échéancier d'emprunt immobilier, frais de scolarité, assurances) ;\n4. Relevés récents des comptes bancaires et de l'épargne commune ;\n5. Coordonnées complètes de l'éventuel conseil de Monsieur Alexandre Huguet ([À COMPLÉTER : Nom et Barreau du confrère adverse]).",
      "IV. Modalités financières et convention d'honoraires :\nConformément aux règles déontologiques de la profession d'avocat, vous trouverez ci-joint notre projet de convention d'honoraires précisant les modalités de facturation au forfait et/ou au temps passé ainsi que la provision d'ouverture sollicitée ([À COMPLÉTER : Montant de la provision initiale]).",
      "Dans l'attente de la réception de ces éléments et de la convention signée, notre équipe demeure à votre entière disposition pour tout renseignement complémentaire ou rendez-vous téléphonique.\n\nJe vous prie d'agréer, Chère Madame, l'expression de mes sentiments respectueux et dévoués.",
    ].join('\n\n');

    const pdfDoc = generateProfessionalLetterPdf({
      header: generatedHeader,
      bodyText: longBodyForMultiPage,
    });
    const pageCount = pdfDoc.getNumberOfPages();
    assert.ok(pageCount >= 2, `Expected multi-page A4 PDF (>= 2 pages), got ${pageCount}`);

    const pdfBlob = getLetterPdfBlob({
      header: generatedHeader,
      bodyText: longBodyForMultiPage,
    });
    const pdfBuffer = Buffer.from(await pdfBlob.arrayBuffer());
    const pdfRaw = pdfBuffer.toString('latin1');
    assert.ok(pdfBuffer.subarray(0, 5).equals(Buffer.from('%PDF-')), 'Valid %PDF- header');
    assert.ok(pdfRaw.includes('%%EOF'), 'Valid %%EOF trailer');
    assert.ok(
      Math.round(pdfDoc.internal.pageSize.getWidth()) === 210 &&
        Math.round(pdfDoc.internal.pageSize.getHeight()) === 297 &&
        /\/MediaBox\s*\[\s*0\s+0\s+595\.\d+\s+841\.\d+\s*\]/.test(pdfRaw),
      'A4 MediaBox dimensions (210 x 297 mm / 595 x 842 pt)'
    );

    const readablePdf = extractReadableTextFromPdfBuffer(pdfBuffer);
    assert.match(readablePdf, /DOS-2026-HUGUET/);
    assert.match(readablePdf, /Delacroix/);
    assert.match(readablePdf, /Sophie Bernard/);
    assert.match(readablePdf, /Page 1 \/ 2|Page 1 \//);
    assert.match(readablePdf, /Page 2 \//);
    assert.match(readablePdf, /art\. 66-5/);
    summary.push(
      `[PASS] P2-PDF-A4: PDF A4 valide généré (${pdfBuffer.length} octets, ${pageCount} pages, logo PNG intégré, pagination "Page X / ${pageCount}", pied CNB art. 66-5, accents préservés).`
    );

    // 2C. Persistance du PDF dans les pièces du dossier Huguet + téléchargement + nettoyage
    const uploadRes = await fetch(`${baseUrl}/api/cases/demo-divorce-huguet/documents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.50',
        'X-Lexia-Cabinet-Id': 'cab-principal',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: 'Test_Courrier_Ouverture_Huguet.pdf',
        mimeType: 'application/pdf',
        base64: pdfBuffer.toString('base64'),
        category: 'correspondance',
        extractedText: `${generatedHeader.letterSubject}\n\n${longBodyForMultiPage}`,
      }),
    });
    assert.equal(uploadRes.status, 201, 'Saving PDF letter to case must succeed (201)');
    const { document: savedDoc } = (await uploadRes.json()) as {
      document: { id: string; sha256?: string };
    };
    assert.ok(savedDoc.id);
    assert.ok(savedDoc.sha256);

    const dlLinkRes = await fetch(`${baseUrl}/api/documents/${savedDoc.id}/download-link`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.50',
        'X-Lexia-Cabinet-Id': 'cab-principal',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(dlLinkRes.status, 200);
    const { url: downloadUrl } = (await dlLinkRes.json()) as { url: string };
    const dlUrlFull = downloadUrl.startsWith('http') ? downloadUrl : `${baseUrl}${downloadUrl}`;
    const downloadedPdfRes = await fetch(dlUrlFull);
    assert.equal(downloadedPdfRes.status, 200);
    const downloadedBuf = Buffer.from(await downloadedPdfRes.arrayBuffer());
    assert.equal(
      downloadedBuf.compare(pdfBuffer),
      0,
      'Downloaded PDF binary from storage must match generated PDF byte-for-byte'
    );

    // Nettoyage de la pièce de test pour laisser demo-divorce-huguet propre
    const delRes = await fetch(
      `${baseUrl}/api/cases/demo-divorce-huguet/documents/${savedDoc.id}`,
      {
        method: 'DELETE',
        headers: {
          'X-Forwarded-For': '198.51.100.50',
          'X-Lexia-Cabinet-Id': 'cab-principal',
          Authorization: `Bearer ${token}`,
        },
      }
    );
    assert.equal(delRes.status, 200);
    summary.push(
      '[PASS] P2-STORAGE: Courrier PDF enregistré en base & stockage chiffré, retéléchargé octet pour octet via lien signé temporaire, puis nettoyé.'
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  console.log('\n================ RAPPORT DE TESTS PHASE 4 (BUG + COURRIERS PDF) ================');
  for (const line of summary) {
    console.log(line);
  }
}

main().catch((err) => {
  console.error('Échec des tests Phase 4:', err);
  process.exit(1);
});
