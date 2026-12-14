/**
 * Server-side Fare & Tax Calculation Engine for Indian Luxury & Self-Drive Rentals
 */
export const calculateBookingFare = ({
  vehicle,
  totalDays = 1,
  totalHours = null,
  isHourly = false,
  tripType = 'self_drive',
  deliveryMode = 'hub_pickup',
  kmPackage = 'limited',
}) => {
  let baseFare = 0;

  if (isHourly && totalHours) {
    const hourlyRate =
      vehicle.pricePerHour && vehicle.pricePerHour > 0
        ? vehicle.pricePerHour
        : Math.max(1, Math.round((vehicle.pricePerDay || 0) / 10));
    baseFare = hourlyRate * totalHours;
  } else {
    baseFare = (vehicle.pricePerDay || 0) * totalDays;
  }

  // Unlimited-km package adds 15% premium
  if (kmPackage === 'unlimited') {
    baseFare = Math.round(baseFare * 1.15);
  }

  // Multi-day loyalty discount (daily bookings only)
  let discount = 0;
  if (!isHourly) {
    if (totalDays >= 7) {
      discount = Math.round(baseFare * 0.1);
    } else if (totalDays >= 3) {
      discount = Math.round(baseFare * 0.05);
    }
  }

  // Chauffeur allowance for chauffeur-driven / outstation / airport trips
  const isChauffeurTrip = ['chauffeur', 'airport_transfer', 'outstation', 'one_way'].includes(tripType);
  const chauffeurFee = isChauffeurTrip
    ? (vehicle.chauffeurFeePerDay || 0) * Math.max(1, totalDays)
    : 0;

  // Delivery fee for doorstep or airport drop-off
  const configuredDeliveryFee = Number(process.env.DELIVERY_FEE_FLAT || 0);
  const deliveryFee =
    deliveryMode === 'doorstep' || deliveryMode === 'airport' ? configuredDeliveryFee : 0;

  const taxableAmount = Math.max(0, baseFare - discount + chauffeurFee + deliveryFee);

  // Indian GST: 5% for chauffeur-driven cab services, 18% for self-drive (enabled via ENABLE_GST=true)
  const gstEnabled = process.env.ENABLE_GST === 'true';
  const gstRate = gstEnabled ? (isChauffeurTrip ? 0.05 : 0.18) : 0;
  const gstAmount = Math.round(taxableAmount * gstRate);

  // Security deposit applies only to self-drive trips
  const securityDeposit = tripType === 'self_drive' ? (vehicle.securityDeposit || 0) : 0;

  const grandTotal = taxableAmount + gstAmount + securityDeposit;

  return {
    baseFare,
    chauffeurFee,
    deliveryFee,
    discount,
    gstRate,
    gstAmount,
    securityDeposit,
    grandTotal,
  };
};
