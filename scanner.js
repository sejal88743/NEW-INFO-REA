const { GoogleGenAI } = require('@google/genai');

const ALLOWED_MODELS = new Set([
  'gemini-helium',
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen'
]);

const ALLOWED_THINKING = new Set(['minimal', 'low', 'medium', 'high']);

const SCHEMAS = {
  SAL_CHALLAN: {
    type: 'object',
    properties: {
      doc_no: { type: 'string' },
      doc_date: { type: 'string', description: 'YYYY-MM-DD' },
      party_name: { type: 'string' },
      broker_name: { type: 'string' },
      station: { type: 'string' },
      parcel_no: { type: 'string' },
      lr_no: { type: 'string' },
      vehicle_no: { type: 'string' },
      transport_name: { type: 'string' },
      due_days: { type: 'number' },
      rate: { type: 'number' },
      remark: { type: 'string' },
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            taka_no: { type: 'string' },
            lot_no: { type: 'string' },
            item_name: { type: 'string' },
            hsn_code: { type: 'string' },
            pcs: { type: 'number' },
            qty: { type: 'number', description: 'Meters / Qty' },
            weight: { type: 'number' },
            rate: { type: 'number' }
          }
        }
      }
    }
  },
  PUR_CHALLAN: {
    type: 'object',
    properties: {
      doc_no: { type: 'string' },
      doc_date: { type: 'string', description: 'YYYY-MM-DD' },
      party_name: { type: 'string' },
      broker_name: { type: 'string' },
      station: { type: 'string' },
      lr_no: { type: 'string' },
      vehicle_no: { type: 'string' },
      transport_name: { type: 'string' },
      remark: { type: 'string' },
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            taka_no: { type: 'string' },
            lot_no: { type: 'string' },
            item_name: { type: 'string' },
            hsn_code: { type: 'string' },
            pcs: { type: 'number' },
            qty: { type: 'number' },
            weight: { type: 'number' },
            rate: { type: 'number' }
          }
        }
      }
    }
  },
  SAL_BILL: {
    type: 'object',
    properties: {
      doc_no: { type: 'string' },
      doc_date: { type: 'string', description: 'YYYY-MM-DD' },
      challan_no: { type: 'string' },
      party_name: { type: 'string' },
      party_gstin: { type: 'string' },
      broker_name: { type: 'string' },
      lr_no: { type: 'string' },
      vehicle_no: { type: 'string' },
      transport_name: { type: 'string' },
      due_days: { type: 'number' },
      discount_amt: { type: 'number' },
      freight_amt: { type: 'number' },
      remark: { type: 'string' },
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            item_name: { type: 'string' },
            hsn_code: { type: 'string' },
            pcs: { type: 'number' },
            qty: { type: 'number' },
            weight: { type: 'number' },
            unit_per: { type: 'string', description: 'M, W, or P' },
            rate: { type: 'number' },
            disc_pct: { type: 'number' },
            gst_rate: { type: 'number' }
          }
        }
      }
    }
  },
  PUR_BILL: {
    type: 'object',
    properties: {
      doc_no: { type: 'string' },
      supp_bill_no: { type: 'string' },
      doc_date: { type: 'string', description: 'YYYY-MM-DD' },
      challan_no: { type: 'string' },
      party_name: { type: 'string' },
      party_gstin: { type: 'string' },
      broker_name: { type: 'string' },
      lr_no: { type: 'string' },
      vehicle_no: { type: 'string' },
      transport_name: { type: 'string' },
      due_days: { type: 'number' },
      discount_amt: { type: 'number' },
      freight_amt: { type: 'number' },
      remark: { type: 'string' },
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            item_name: { type: 'string' },
            hsn_code: { type: 'string' },
            pcs: { type: 'number' },
            qty: { type: 'number' },
            weight: { type: 'number' },
            unit_per: { type: 'string', description: 'M, W, or P' },
            rate: { type: 'number' },
            disc_pct: { type: 'number' },
            gst_rate: { type: 'number' }
          }
        }
      }
    }
  },
  RECEIPT: {
    type: 'object',
    properties: {
      doc_date: { type: 'string', description: 'YYYY-MM-DD' },
      dep_date: { type: 'string', description: 'YYYY-MM-DD' },
      bank_name: { type: 'string' },
      party_name: { type: 'string' },
      pay_mode: { type: 'string', description: 'CHQ, NEFT, RTGS, UPI, or CASH' },
      cheque_no: { type: 'string' },
      chq_bank: { type: 'string' },
      amount: { type: 'number' },
      ref_bill_no: { type: 'string' },
      narration: { type: 'string' }
    }
  },
  PAYMENT: {
    type: 'object',
    properties: {
      doc_date: { type: 'string', description: 'YYYY-MM-DD' },
      dep_date: { type: 'string', description: 'YYYY-MM-DD' },
      bank_name: { type: 'string' },
      party_name: { type: 'string' },
      pay_mode: { type: 'string', description: 'CHQ, NEFT, RTGS, UPI, or CASH' },
      cheque_no: { type: 'string' },
      chq_bank: { type: 'string' },
      amount: { type: 'number' },
      ref_bill_no: { type: 'string' },
      narration: { type: 'string' }
    }
  },
  TAKA_PROD: {
    type: 'object',
    properties: {
      prod_date: { type: 'string', description: 'YYYY-MM-DD' },
      shift: { type: 'string', description: 'DAY, NIGHT, A, B, or C' },
      beam_no: { type: 'string' },
      lot_no: { type: 'string' },
      item_name: { type: 'string' },
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            taka_no: { type: 'string' },
            loom_no: { type: 'string' },
            item_name: { type: 'string' },
            lot_no: { type: 'string' },
            meters: { type: 'number' },
            weight: { type: 'number' },
            grade: { type: 'string' },
            worker_name: { type: 'string' },
            rate: { type: 'number' },
            shift: { type: 'string' }
          }
        }
      }
    }
  },
  WORKER_PROD: {
    type: 'object',
    properties: {
      prod_date: { type: 'string', description: 'YYYY-MM-DD' },
      shift: { type: 'string', description: 'DAY, NIGHT, A, B, or C' },
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            worker_name: { type: 'string' },
            shift: { type: 'string' },
            loom_no: { type: 'string' },
            item_name: { type: 'string' },
            meters: { type: 'number' },
            bmtr: { type: 'number' },
            weight: { type: 'number' },
            rate: { type: 'number' },
            remark: { type: 'string' }
          }
        }
      }
    }
  }
};

const PROMPTS = {
  SAL_CHALLAN: 'Extract all details from this Textile Sales Delivery Challan (Takawise or normal). Convert dates to YYYY-MM-DD. Extract every taka/line item with taka_no, lot_no, item_name, pcs, meters (as qty), weight, rate.',
  PUR_CHALLAN: 'Extract all details from this Textile/Yarn Purchase Challan / Inward Slip. Convert dates to YYYY-MM-DD. Extract every item line.',
  SAL_BILL: 'Extract all details from this Indian GST Sales Tax Invoice. Convert dates to YYYY-MM-DD. For each line item extract item_name, hsn_code, pcs, qty, weight, unit_per (M/W/P), rate, disc_pct, gst_rate (total GST % e.g. CGST 2.5 + SGST 2.5 = 5).',
  PUR_BILL: 'Extract all details from this Indian GST Purchase Bill (e.g., Yarn or Grey bill). Convert dates to YYYY-MM-DD. Put supplier bill number in supp_bill_no. Extract total gst_rate (e.g. 5 or 12 or 18) and unit_per (M/W/P).',
  RECEIPT: 'Extract bank/cash receipt details from this cheque, deposit slip, UPI/NEFT screenshot, or receipt voucher. Convert dates to YYYY-MM-DD. Extract party_name, bank_name, chq_bank, cheque_no, pay_mode, amount, ref_bill_no, narration.',
  PAYMENT: 'Extract bank/cash payment details from this cheque, payment slip, UPI/NEFT screenshot, or payment voucher. Convert dates to YYYY-MM-DD. Extract party_name, bank_name, chq_bank, cheque_no, pay_mode, amount, ref_bill_no, narration.',
  TAKA_PROD: 'Extract all Taka No-wise textile loom production entries from this slip/register photo. Convert date to YYYY-MM-DD. For every row extract taka_no, loom_no, item_name, lot_no, meters, weight, grade, worker_name, shift, rate.',
  WORKER_PROD: 'Extract all Worker Shift-wise textile loom production entries from this register photo. Convert date to YYYY-MM-DD. For every row extract worker_name, shift (DAY/NIGHT/A/B/C), loom_no, item_name, meters, bmtr (damage/fold meters), weight, rate, remark.'
};

function getClient() {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured in server environment (Settings > Secrets).');
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
  });
}

function resolveModel(model) {
  const m = String(model || '').trim();
  return ALLOWED_MODELS.has(m) ? m : 'gemini-helium';
}

function resolveThinking(level, model) {
  const lv = String(level || '').trim().toLowerCase();
  if (!ALLOWED_THINKING.has(lv)) return 'low';
  if (lv === 'minimal' && model === 'gemini-4-hydrogen') return 'low';
  return lv;
}

async function scanEntryImage({ entryType, imageBase64, mimeType, model, thinkingLevel }) {
  const schema = SCHEMAS[entryType];
  if (!schema) throw new Error(`Unsupported scan entry type: ${entryType}`);
  if (!imageBase64) throw new Error('No image data provided.');

  const cleanBase64 = String(imageBase64).replace(/^data:[^;]+;base64,/, '');
  const ai = getClient();
  const useModel = resolveModel(model);
  const useThinking = resolveThinking(thinkingLevel, useModel);

  const interaction = await ai.interactions.create({
    model: useModel,
    input: [
      {
        type: 'image',
        mime_type: mimeType || 'image/jpeg',
        data: cleanBase64
      },
      {
        type: 'text',
        text: PROMPTS[entryType]
      }
    ],
    system_instruction: 'You are an expert Indian textile ERP OCR extractor. Extract accurate numbers, dates (YYYY-MM-DD), GSTINs, HSN codes, taka numbers, meters, weights, rates, cheque numbers, and Hindi/English handwritten notes. Return strictly valid JSON matching the requested schema. Leave missing strings empty and missing numbers as 0.',
    generation_config: { thinking_level: useThinking },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema
    },
    store: false
  });

  const raw = (interaction.output_text || '').trim();
  if (!raw) throw new Error('AI scanner returned empty output.');
  return { parsed: JSON.parse(raw), model: useModel };
}

// Public open-source GSTIN business info search using Google Search grounding (when GEMINI_API_KEY is available)
async function lookupGstinViaWeb(gstin, preferredModel) {
  const ai = getClient();
  const useModel = resolveModel(preferredModel);
  const gstSchema = {
    type: 'object',
    properties: {
      found: { type: 'boolean' },
      legal_name: { type: 'string' },
      trade_name: { type: 'string' },
      address1: { type: 'string' },
      city: { type: 'string' },
      pincode: { type: 'string' },
      state_name: { type: 'string' },
      registration_type: { type: 'string' },
      status: { type: 'string' },
      source: { type: 'string' }
    }
  };
  const interaction = await ai.interactions.create({
    model: useModel,
    input: `Look up public Indian GST registration details for GSTIN ${gstin} from public GST directories (like GST portal info, IndiaFilings, ClearTax, Razorpay GST lookup, MasterGST, etc.). Return ONLY verified public info you find. If not found, set found=false and leave address fields empty. Never guess or invent an address.`,
    tools: [{ type: 'google_search' }],
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: gstSchema
    },
    store: false
  });
  const raw = (interaction.output_text || '').trim();
  if (!raw) return { found: false };
  return JSON.parse(raw);
}

module.exports = { scanEntryImage, lookupGstinViaWeb, SCHEMAS, ALLOWED_MODELS: [...ALLOWED_MODELS] };
