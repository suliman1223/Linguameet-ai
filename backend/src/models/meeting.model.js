const mongoose = require('mongoose');
const Schema = mongoose.Schema;
const meetingSchema = new Schema({
   user_id:{
        type:String,
        
   },
    meetingCode: {
        type: String,
        required: true
    },
    date: {
        type: Date,
        required: true,
        default: Date.now
    },
    
}, { timestamps: true });

const Meeting = mongoose.model('Meeting', meetingSchema);
module.exports = Meeting;