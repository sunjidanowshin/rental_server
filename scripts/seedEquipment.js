require('dotenv').config({ quiet: true });

const { closeDB, connectDB, getDB } = require('../src/config/db');
const { ensureSeedUser } = require('../src/utils/seedUsers');

const image = (photoId) =>
  `https://images.unsplash.com/photo-${photoId}?auto=format&fit=crop&w=1200&q=80`;

const SAMPLE_EQUIPMENT = [
  {
    name: 'CAT 320 Hydraulic Excavator',
    description:
      '20-ton tracked excavator with a 1.5 cubic yard bucket, ideal for site prep, trenching, and demolition work.',
    category: 'Construction Equipment',
    location: 'Austin, TX',
    rentalPrice: 350,
    rentalType: 'daily',
    availableQuantity: 2,
    condition: 'Excellent',
    brand: 'Caterpillar',
    model: '320',
    image: image('1590496793929-36417d3117de'),
    terms:
      'Valid operator certification is required. Fuel and delivery are not included. Renter is responsible for damage beyond normal wear.',
  },
  {
    name: 'Canon EOS R5 Mirrorless Camera Kit',
    description:
      '45MP full-frame mirrorless camera kit with a 24-105mm lens, two batteries, charger, and padded carrying case.',
    category: 'Photography Equipment',
    location: 'Seattle, WA',
    rentalPrice: 85,
    rentalType: 'daily',
    availableQuantity: 3,
    condition: 'Excellent',
    brand: 'Canon',
    model: 'EOS R5',
    image: image('1516035069371-29a1b244cc32'),
    terms:
      'Kit must be returned with all accessories. Renter is responsible for loss or damage. A refundable deposit is required.',
  },
  {
    name: 'Ford Transit 250 Cargo Van',
    description:
      'High-roof cargo van with 3,800 lb payload capacity, shelving, and a backup camera for local deliveries and moves.',
    category: 'Vehicles & Transportation',
    location: 'Chicago, IL',
    rentalPrice: 120,
    rentalType: 'daily',
    availableQuantity: 2,
    condition: 'Good',
    brand: 'Ford',
    model: 'Transit 250',
    image: image('1543465077-db45d34b88a5'),
    terms:
      "Valid driver's license and proof of insurance are required. Mileage is limited to 150 miles per day.",
  },
  {
    name: 'John Deere 5055E Utility Tractor',
    description:
      '55 HP utility tractor with a front-end loader and three-point hitch for lifting, hauling, and field work.',
    category: 'Agriculture Equipment',
    location: 'Des Moines, IA',
    rentalPrice: 210,
    rentalType: 'daily',
    availableQuantity: 2,
    condition: 'Excellent',
    brand: 'John Deere',
    model: '5055E',
    image: image('1625246333195-78d9c38ad449'),
    terms:
      'Operator must follow all safety guidelines. Fuel is not included. Delivery within 30 miles is available.',
  },
  {
    name: 'Epson Pro EX11000 Laser Projector',
    description:
      '4,600-lumen full HD laser projector with HDMI and wireless casting for conferences, classrooms, and outdoor movies.',
    category: 'Electronics',
    location: 'New York, NY',
    rentalPrice: 280,
    rentalType: 'weekly',
    availableQuantity: 3,
    condition: 'Excellent',
    brand: 'Epson',
    model: 'Pro EX11000',
    image: image('1478720568477-152d9b164e26'),
    terms:
      'Includes projector, remote, power cable, and HDMI cable. Renter must provide a screen and stable mounting surface.',
  },
  {
    name: '40x20 ft Frame Tent',
    description:
      'Weather-resistant frame tent that seats up to 80 guests, with sidewalls available for weddings, markets, and corporate events.',
    category: 'Event Equipment',
    location: 'Atlanta, GA',
    rentalPrice: 180,
    rentalType: 'daily',
    availableQuantity: 2,
    condition: 'Good',
    brand: 'Tentnology',
    model: 'Frame 40x20',
    image: image('1519167758481-83f550bb49b3'),
    terms:
      'Price includes delivery, setup, and teardown within 20 miles. Renter must provide a level setup area.',
  },
  {
    name: 'Portable Concrete Mixer 3.5 cu ft',
    description:
      'Towable electric concrete mixer with a 3.5 cubic foot drum, stand, and wheels for small slabs and repairs.',
    category: 'Construction Equipment',
    location: 'Denver, CO',
    rentalPrice: 45,
    rentalType: 'daily',
    availableQuantity: 6,
    condition: 'Good',
    brand: 'Kushlan',
    model: 'KPRO350',
    image: image('1504307651254-35680f356dfd'),
    terms:
      'Unit ships clean and ready to use. Renter supplies concrete and power. Delivery is available within 20 miles.',
  },
  {
    name: 'DJI RS 4 Pro Gimbal Stabilizer',
    description:
      'Professional 3-axis gimbal for mirrorless cameras up to 10 lb, with focus control, batteries, and carrying case.',
    category: 'Photography Equipment',
    location: 'San Francisco, CA',
    rentalPrice: 210,
    rentalType: 'weekly',
    availableQuantity: 4,
    condition: 'Excellent',
    brand: 'DJI',
    model: 'RS 4 Pro',
    image: image('1495707902641-75cac588d2e9'),
    terms:
      'Includes gimbal, batteries, charger, and case. A valid ID and refundable deposit are required.',
  },
  {
    name: '16 ft Utility Trailer',
    description:
      'Heavy-duty tandem-axle utility trailer with ramps, tie-down points, and a 7,000 lb gross vehicle weight rating.',
    category: 'Vehicles & Transportation',
    location: 'Nashville, TN',
    rentalPrice: 320,
    rentalType: 'weekly',
    availableQuantity: 4,
    condition: 'Good',
    brand: 'Big Tex',
    model: '60PI-16',
    image: image('1601584115197-04ecc0da31d7'),
    terms:
      'Trailer must be towed with an appropriate hitch and working lights. Renter provides their own ball mount.',
  },
  {
    name: 'Tow-Behind Wood Chipper 6 in.',
    description:
      'Gas-powered wood chipper that handles branches up to 6 inches in diameter, with a 360-degree discharge chute.',
    category: 'Agriculture Equipment',
    location: 'Portland, OR',
    rentalPrice: 95,
    rentalType: 'daily',
    availableQuantity: 3,
    condition: 'Good',
    brand: 'Titan',
    model: '60',
    image: image('1592982537447-7440770cbfc9'),
    terms:
      'Renter must wear protective equipment. Fuel and trailer are not included. Unit must be returned clean.',
  },
  {
    name: 'QSC K12.2 Powered PA Speaker Pair',
    description:
      'Two 2,000-watt powered 12-inch speakers with stands, cables, and covers for live music, DJs, and presentations.',
    category: 'Electronics',
    location: 'Miami, FL',
    rentalPrice: 900,
    rentalType: 'monthly',
    availableQuantity: 4,
    condition: 'Excellent',
    brand: 'QSC',
    model: 'K12.2',
    image: image('1545454675-3531b543be5d'),
    terms:
      'Pair includes stands, power cables, and covers. Renter is responsible for safe volume levels and power access.',
  },
  {
    name: 'LED Uplighting Package (12 Lights)',
    description:
      'Twelve wireless RGB LED uplights with a DMX controller, stands, and cables for weddings and corporate events.',
    category: 'Event Equipment',
    location: 'Las Vegas, NV',
    rentalPrice: 420,
    rentalType: 'weekly',
    availableQuantity: 5,
    condition: 'Excellent',
    brand: 'Chauvet DJ',
    model: 'SlimPAR 64',
    image: image('1470229722913-7c0e2dbbafd3'),
    terms:
      'Package includes 12 lights, controller, stands, and cables. Renter is responsible for safe power access.',
  },
];

const seedEquipment = async () => {
  await connectDB();

  const db = getDB();

  const owner = await ensureSeedUser(db, {
    name: (process.env.OWNER_NAME || '').trim() || 'Demo Owner',
    email: (process.env.OWNER_EMAIL || '').trim().toLowerCase() || 'owner@rentgear.com',
    role: 'owner',
    password: process.env.OWNER_PASSWORD,
  });

  const equipment = db.collection('equipment');
  const removed = await equipment.deleteMany({ isSeedData: true });
  const now = Date.now();

  const items = SAMPLE_EQUIPMENT.map((item, index) => ({
    ...item,
    status: 'approved',
    ownerId: owner.id,
    ownerName: owner.name,
    ownerEmail: owner.email,
    isSeedData: true,
    createdAt: new Date(now - index * 60 * 60 * 1000),
    updatedAt: new Date(now - index * 60 * 60 * 1000),
  }));

  await equipment.insertMany(items);

  console.log(`Seeded ${items.length} approved equipment items for ${owner.email}.`);
  console.log(`Owner user: ${owner.email} (${owner.id})`);

  if (owner.generatedPassword) {
    console.log(`Generated owner password: ${owner.generatedPassword}`);
    console.log('Copy this password now; it is not stored anywhere else.');
  } else if (owner.passwordState === 'updated') {
    console.log('Owner password: updated from OWNER_PASSWORD');
  } else if (owner.passwordState === 'configured') {
    console.log('Owner password: set from OWNER_PASSWORD');
  } else {
    console.log('Owner password: unchanged (existing credential account)');
  }

  if (removed.deletedCount > 0) {
    console.log(`Replaced ${removed.deletedCount} previously seeded equipment item(s).`);
  }
};

seedEquipment()
  .catch((error) => {
    console.error('Equipment seed failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDB();
  });
