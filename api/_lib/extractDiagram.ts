import {GoogleGenAI, Type} from '@google/genai';

export interface ExtractDiagramInput {
  fileBase64?: string;
  mimeType?: string;
  qetXml?: string;
  fileName?: string;
}

export type ExtractDiagramResult =
  | {
      ok: true;
      data: {
        empresa: string;
        nomeProjeto: string;
        circuito: string;
        data: string;
        folhas: string;
        rev: string;
      };
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function extractDiagramWithGemini(
  input: ExtractDiagramInput
): Promise<ExtractDiagramResult> {
  const fileBase64 = typeof input.fileBase64 === 'string' ? input.fileBase64 : '';
  const mimeType = typeof input.mimeType === 'string' ? input.mimeType : '';
  const qetXml = typeof input.qetXml === 'string' ? input.qetXml : '';
  const fileName = typeof input.fileName === 'string' ? input.fileName.slice(0, 180) : '';

  if (!fileBase64 && !qetXml) {
    return {
      ok: false,
      status: 400,
      error: 'Nenhum arquivo PDF ou .QET enviado para análise.',
    };
  }

  const ai = getGeminiClient();
  if (!ai) {
    return {
      ok: false,
      status: 503,
      error:
        'Leitura automática de PDF não configurada no servidor (GEMINI_API_KEY ausente). O arquivo continua anexado para preenchimento manual abaixo.',
    };
  }

  try {
    const prompt = [
      'Você é um engenheiro eletricista especialista em leitura de diagramas elétricos e carimbos técnicos do QElectroTech.',
      'Analise cuidadosamente o documento enviado (especialmente o carimbo técnico no rodapé/canto inferior direito de todas as folhas) e conte exatamente o número total de páginas/folhas.',
      'Extraia os campos abaixo em português:',
      '- empresa: Nome da empresa / cliente (se não constar, deixe vazio "").',
      '- nomeProjeto: Nome do projeto ou painel elétrico (ex: "PAINEL QGBT-01").',
      '- circuito: Descrição do circuito ou título da folha (ex: "COMANDO E FORÇA 380V").',
      '- data: Data no formato DD/MM/AAAA (se houver, converta para DD/MM/AAAA; senão deixe "").',
      '- folhas: Número total de páginas/folhas como string numérica (ex: "3").',
      '- rev: Revisão do documento com 2 dígitos (ex: "00", "01"). Se não constar, retorne "00".',
      fileName ? `Nome do arquivo original para referência auxiliar: ${fileName}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const parts: Array<{text?: string; inlineData?: {mimeType: string; data: string}}> = [];

    if (fileBase64 && mimeType === 'application/pdf') {
      const cleanBase64 = fileBase64.includes(',')
        ? fileBase64.slice(fileBase64.indexOf(',') + 1)
        : fileBase64;
      parts.push({
        inlineData: {
          mimeType: 'application/pdf',
          data: cleanBase64,
        },
      });
      parts.push({text: prompt});
    } else if (qetXml) {
      const trimmedXml = qetXml.slice(0, 120_000);
      parts.push({
        text: `${prompt}\n\nConteúdo do arquivo QElectroTech (.qet XML):\n${trimmedXml}`,
      });
    } else {
      return {
        ok: false,
        status: 400,
        error: 'Formato não suportado. Envie um arquivo .PDF ou .QET.',
      };
    }

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [{role: 'user', parts}],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            empresa: {
              type: Type.STRING,
              description: 'Nome da empresa ou cliente exibido no carimbo técnico',
            },
            nomeProjeto: {
              type: Type.STRING,
              description: 'Nome do projeto ou painel elétrico (ex: PAINEL QGBT-01)',
            },
            circuito: {
              type: Type.STRING,
              description: 'Descrição do circuito elétrico (ex: COMANDO E FORÇA 380V)',
            },
            data: {
              type: Type.STRING,
              description: 'Data do projeto no formato DD/MM/AAAA',
            },
            folhas: {
              type: Type.STRING,
              description: 'Quantidade total de páginas ou folhas do PDF/projeto',
            },
            rev: {
              type: Type.STRING,
              description: 'Número de revisão do diagrama, padrão 00',
            },
          },
          required: ['empresa', 'nomeProjeto', 'circuito', 'data', 'folhas', 'rev'],
        },
      },
    });

    const rawText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(rawText) as Record<string, unknown>;

    return {
      ok: true,
      data: {
        empresa: typeof parsed.empresa === 'string' ? parsed.empresa.trim() : '',
        nomeProjeto: typeof parsed.nomeProjeto === 'string' ? parsed.nomeProjeto.trim() : '',
        circuito: typeof parsed.circuito === 'string' ? parsed.circuito.trim() : '',
        data: typeof parsed.data === 'string' ? parsed.data.trim() : '',
        folhas: typeof parsed.folhas === 'string' ? parsed.folhas.trim() : '',
        rev: typeof parsed.rev === 'string' && parsed.rev.trim() ? parsed.rev.trim() : '00',
      },
    };
  } catch (err) {
    console.error('Diagram extraction error:', err);
    return {
      ok: false,
      status: 502,
      error:
        'Não foi possível ler o carimbo automaticamente no momento. O arquivo continua anexado — preencha os campos manualmente abaixo.',
    };
  }
}
