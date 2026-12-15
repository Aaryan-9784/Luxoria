import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import api from '../../services/api';

const initialState = {
  vehicles: [],
  bookings: [],
  stats: null,
  loading: false,
  error: null,
};

export const fetchVendorVehicles = createAsyncThunk('vendor/fetchVehicles', async (_, { rejectWithValue }) => {
  try {
    const response = await api.get('/vehicles/vendor?limit=50');
    return response.data.data;
  } catch (error) {
    return rejectWithValue(error.response?.data?.error?.message || 'Failed to fetch vendor vehicles');
  }
});

export const fetchVendorBookings = createAsyncThunk('vendor/fetchBookings', async (_, { rejectWithValue }) => {
  try {
    const response = await api.get('/bookings/vendor?limit=50');
    return response.data.data;
  } catch (error) {
    return rejectWithValue(error.response?.data?.error?.message || 'Failed to fetch vendor bookings');
  }
});

export const updateBookingStatus = createAsyncThunk('vendor/updateBookingStatus', async ({ id, status }, { rejectWithValue }) => {
  try {
    const response = await api.put(`/bookings/${id}/status`, { status });
    return response.data.data.booking;
  } catch (error) {
    return rejectWithValue(error.response?.data?.error?.message || 'Failed to update booking status');
  }
});

export const createVendorVehicle = createAsyncThunk('vendor/createVehicle', async (vehicleData, { rejectWithValue }) => {
  try {
    const response = await api.post('/vehicles', vehicleData);
    return response.data.data.vehicle;
  } catch (error) {
    return rejectWithValue(error.response?.data?.error?.message || 'Failed to create vehicle');
  }
});

export const deleteVendorVehicle = createAsyncThunk('vendor/deleteVehicle', async (id, { rejectWithValue }) => {
  try {
    await api.delete(`/vehicles/${id}`);
    return id;
  } catch (error) {
    return rejectWithValue(error.response?.data?.error?.message || 'Failed to delete vehicle');
  }
});

export const updateVehicleImages = createAsyncThunk('vendor/updateVehicleImages', async ({ id, images }, { rejectWithValue }) => {
  try {
    const response = await api.put(`/vehicles/${id}`, { images });
    return response.data.data.vehicle;
  } catch (error) {
    return rejectWithValue(error.response?.data?.error?.message || 'Failed to update vehicle images');
  }
});

export const addVehicleBlockedDates = createAsyncThunk(
  'vendor/addBlockedDates',
  async ({ vehicleId, startDate, endDate, note }, { rejectWithValue }) => {
    try {
      const response = await api.post(`/vehicles/${vehicleId}/blocked-dates`, {
        startDate,
        endDate,
        note,
      });
      return response.data.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.error?.message || 'Failed to block dates');
    }
  }
);

export const removeVehicleBlockedDates = createAsyncThunk(
  'vendor/removeBlockedDates',
  async ({ vehicleId, blockId }, { rejectWithValue }) => {
    try {
      const response = await api.delete(`/vehicles/${vehicleId}/blocked-dates/${blockId}`);
      return response.data.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.error?.message || 'Failed to remove blocked dates');
    }
  }
);

export const vendorSlice = createSlice({
  name: 'vendor',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      // Vehicles
      .addCase(fetchVendorVehicles.pending, (state) => { state.loading = true; })
      .addCase(fetchVendorVehicles.fulfilled, (state, action) => {
        state.loading = false;
        state.vehicles = action.payload;
        // Basic stat computation
        state.stats = {
          ...state.stats,
          totalVehicles: action.payload.length,
          pendingApprovals: action.payload.filter(v => v.status === 'pending').length
        };
      })
      .addCase(fetchVendorVehicles.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })
      
      // Bookings
      .addCase(fetchVendorBookings.pending, (state) => { state.loading = true; })
      .addCase(fetchVendorBookings.fulfilled, (state, action) => {
        state.loading = false;
        state.bookings = action.payload;
        
        // Confirmed, active, or completed bookings represent customer-paid rentals
        const paidBookings = action.payload.filter(b => ['confirmed', 'active', 'completed'].includes(b.status));
        const grossRevenue = paidBookings.reduce((sum, b) => sum + (b.totalAmount || 0), 0);
        const platformFees = grossRevenue * 0.15; // 15% platform commission
        const netRevenue = grossRevenue * 0.85;   // 85% net vendor payout

        // Pending payouts = confirmed/active bookings awaiting trip completion
        const pendingPayouts = action.payload
          .filter(b => ['confirmed', 'active'].includes(b.status))
          .reduce((sum, b) => sum + ((b.totalAmount || 0) * 0.85), 0);

        // Settled payouts = completed bookings
        const settledPayouts = action.payload
          .filter(b => b.status === 'completed')
          .reduce((sum, b) => sum + ((b.totalAmount || 0) * 0.85), 0);
          
        // Active rentals = confirmed + currently active
        const active = action.payload.filter(b => ['confirmed', 'active'].includes(b.status));

        // Pending requests = bookings awaiting vendor action
        const pendingBookings = action.payload.filter(b => b.status === 'pending');

        state.stats = {
          ...state.stats,
          grossRevenue,
          platformFees,
          totalRevenue: netRevenue,
          pendingPayouts,
          settledPayouts,
          activeRentals: active.length,
          totalBookings: action.payload.length,
          pendingRequests: pendingBookings.length,
        };
      })
      .addCase(fetchVendorBookings.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })

      // Update Booking Status
      .addCase(updateBookingStatus.fulfilled, (state, action) => {
        const index = state.bookings.findIndex(b => b._id === action.payload._id);
        if (index !== -1) {
          state.bookings[index] = action.payload;
        }
      })
      
      // Create Vehicle
      .addCase(createVendorVehicle.fulfilled, (state, action) => {
        state.vehicles.unshift(action.payload);
        if (state.stats) {
          state.stats.totalVehicles += 1;
          if (action.payload.status === 'pending') {
            state.stats.pendingApprovals += 1;
          }
        }
      })
      
      // Delete Vehicle
      .addCase(deleteVendorVehicle.fulfilled, (state, action) => {
        state.vehicles = state.vehicles.filter(v => v._id !== action.payload);
        if (state.stats) {
          state.stats.totalVehicles = Math.max(0, state.stats.totalVehicles - 1);
        }
      })

      // Update Vehicle Images — sync updated vehicle back into Redux state
      .addCase(updateVehicleImages.fulfilled, (state, action) => {
        const idx = state.vehicles.findIndex(v => v._id === action.payload._id);
        if (idx !== -1) {
          state.vehicles[idx] = action.payload;
        }
      })

      // Sync blockedDates back into the matching vehicle in Redux state
      .addCase(addVehicleBlockedDates.fulfilled, (state, action) => {
        const idx = state.vehicles.findIndex(v => v._id === action.payload.vehicleId);
        if (idx !== -1) {
          state.vehicles[idx].blockedDates = action.payload.blockedDates;
        }
      })
      .addCase(removeVehicleBlockedDates.fulfilled, (state, action) => {
        const idx = state.vehicles.findIndex(v => v._id === action.payload.vehicleId);
        if (idx !== -1) {
          state.vehicles[idx].blockedDates = action.payload.blockedDates;
        }
      });
  }
});

export default vendorSlice.reducer;
