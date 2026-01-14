// sendbirdPOC.js
import axios from 'axios';

// ================= CONFIG =================
const CHAT_API_TOKEN = '64e40206d5b6ee456121dc8d059c42a4b2d66028'; // Master API token (Chat)
const DESK_API_TOKEN = '7c0ae2a6e3770e93354e218d049a4b01b221629c'; // Desk API key
const APP_ID = 'AB62D611-6DE8-42B9-AE51-BE6B1B3DBDD4';
const CUSTOMER_ID = 'test_user_1';
const AGENT_ID = 'sendbird_desk_agent_id_e5303c5e-1642-44cf-97d9-34a78768bba5';

// ================= CREATE USER (Chat) =================
const createUser = async () => {
  try {
    const response = await axios.post(
      `https://api-${APP_ID}.sendbird.com/v3/users`,

      {
        user_id: CUSTOMER_ID,
        nickname: 'Test User',
        profile_url: 'https://alpha-hub.ai/logo.svg',
      },
      { headers: { 'Api-Token': CHAT_API_TOKEN, 'Content-Type': 'application/json' } }
    );
    console.log('✅ User created:', response.data);
  } catch (err) {
    if (err.response?.data?.code === 400202) {
      console.log(`ℹ️ User ${CUSTOMER_ID} already exists. Skipping creation.`);
    } else {
      console.error('❌ User creation error:', err.response?.data || err.message);
    }
  }
};
const createTicket = async () => {
  try {
    const response = await axios.post(
      `https://desk-api-us-1.sendbird.com/platform/v1/tickets`, // adjust region!
      {
        title: 'POC Test Ticket',
        description: 'Ticket created via local POC',
        user_id: CUSTOMER_ID,
        assigned_agent_id: AGENT_ID,
      },
      { headers: { Authorization: `Token ${DESK_API_TOKEN}`, 'Content-Type': 'application/json' } }
    );
    console.log('✅ Ticket created:', response.data);
  } catch (err) {
    console.error('❌ Ticket creation error:', err.response?.data || err.message);
  }
};

// ================= RUN POC =================
const runPOC = async () => {
  await createUser();
  await createTicket();
};

runPOC();
