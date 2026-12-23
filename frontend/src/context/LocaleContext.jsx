import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Globe2 } from "lucide-react";
import { useAuth } from "./AuthContext";

export const SUPPORTED_LANGUAGES = [
    { value: "en", short: "EN", label: "English" },
    { value: "hi", short: "हि", label: "Hindi" },
    { value: "mr", short: "म", label: "Marathi" },
];

const CATALOG = {
    hi: {
        "Language":"भाषा","Select language":"भाषा चुनें","English":"अंग्रेज़ी","Hindi":"हिन्दी","Marathi":"मराठी",
        "Smart Grievance Redressal Platform":"स्मार्ट शिकायत निवारण मंच","Smart Grievance Platform":"स्मार्ट शिकायत मंच",
        "Your voice matters.":"आपकी आवाज़ मायने रखती है।","We're here to help.":"हम आपकी मदद के लिए यहाँ हैं।",
        "Report public issues, follow every step of the resolution, and hold departments accountable — all in one place.":"सार्वजनिक समस्याएँ दर्ज करें, समाधान की हर स्थिति जानें और विभागों की जवाबदेही सुनिश्चित करें — सब कुछ एक ही जगह।",
        "Policy-driven routing to the right department":"नीति के अनुसार सही विभाग को शिकायत भेजना","Transparent tracking with SLA visibility":"समय-सीमा के साथ पारदर्शी ट्रैकिंग","AI-assisted grievance processing":"AI की सहायता से शिकायतों का प्रबंधन",
        "Citizen":"नागरिक","System Admin":"सिस्टम प्रशासक","Department Admin":"विभाग प्रशासक","Officer":"अधिकारी","System Administrator":"सिस्टम प्रशासक",
        "Menu":"मेन्यू","Logout":"लॉग आउट","Dashboard":"डैशबोर्ड","Submit Grievance":"शिकायत दर्ज करें","My Grievances":"मेरी शिकायतें","Track Grievance":"शिकायत ट्रैक करें","Notifications":"सूचनाएँ","Profile & Settings":"प्रोफ़ाइल और सेटिंग्स",
        "Resolution Approvals":"समाधान अनुमोदन","Assigned Grievances":"सौंपी गई शिकायतें","Resolution Management":"समाधान प्रबंधन","All Grievances":"सभी शिकायतें","Human Review Centre":"मानवीय समीक्षा केंद्र","Manage Users":"उपयोगकर्ता प्रबंधन","Manage Departments":"विभाग प्रबंधन","Manage Categories":"श्रेणी प्रबंधन","Analytics & Reports":"विश्लेषण और रिपोर्ट","AI Workflow":"AI कार्यप्रवाह",
        "Welcome to your citizen portal":"आपके नागरिक पोर्टल में स्वागत है","Department administration workspace":"विभाग प्रशासन कार्यक्षेत्र","Officer workspace":"अधिकारी कार्यक्षेत्र","System administration console":"सिस्टम प्रशासन कंसोल",
        "Choose your login":"अपना लॉगिन चुनें","Select the account type you want to use to continue to GrievSathi.":"GrievSathi पर आगे बढ़ने के लिए अपना खाता प्रकार चुनें।",
        "Report a public issue and track your grievances.":"सार्वजनिक समस्या दर्ज करें और अपनी शिकायतों की स्थिति देखें।","Manage the platform, departments and staff accounts.":"प्लेटफ़ॉर्म, विभागों और कर्मचारियों के खातों का प्रबंधन करें।","Manage your department's grievance queue and officers.":"अपने विभाग की शिकायतों और अधिकारियों का प्रबंधन करें।","View assigned grievances and update their progress.":"सौंपी गई शिकायतें देखें और उनकी प्रगति अपडेट करें।",
        "Staff accounts are created by the System Admin. If you are an official, use the login page matching your assigned role.":"कर्मचारी खाते सिस्टम प्रशासक बनाते हैं। अधिकारी अपने निर्धारित पद के अनुसार लॉगिन करें।",
        "Citizen Login":"नागरिक लॉगिन","System Admin Login":"सिस्टम प्रशासक लॉगिन","Department Admin Login":"विभाग प्रशासक लॉगिन","Officer Login":"अधिकारी लॉगिन",
        "Sign in to submit and track your grievances.":"शिकायत दर्ज करने और उसकी स्थिति देखने के लिए लॉगिन करें।","Authorized platform administration access.":"केवल अधिकृत प्लेटफ़ॉर्म प्रशासकों के लिए।","Access your assigned department workspace.":"अपने निर्धारित विभाग के कार्यक्षेत्र में प्रवेश करें।","Access grievances assigned to you.":"आपको सौंपी गई शिकायतों तक पहुँचें।",
        "Use your verified Google account to continue.":"आगे बढ़ने के लिए अपना सत्यापित Google खाता उपयोग करें।","Use your administrator email and password.":"अपना प्रशासक ईमेल और पासवर्ड उपयोग करें।","Use the official credentials provided by your System Admin.":"सिस्टम प्रशासक द्वारा दिए गए आधिकारिक लॉगिन विवरण उपयोग करें।","Use the official credentials provided by your department.":"अपने विभाग द्वारा दिए गए आधिकारिक लॉगिन विवरण उपयोग करें।",
        "Change account type":"खाता प्रकार बदलें","Secure citizen access":"सुरक्षित नागरिक प्रवेश","Official email address":"आधिकारिक ईमेल पता","Password":"पासवर्ड","Your account password":"आपके खाते का पासवर्ड","Continue":"आगे बढ़ें","Loading...":"लोड हो रहा है...","Signing you in...":"लॉगिन किया जा रहा है...","Signing in...":"लॉगिन हो रहा है...",
        "Staff accounts are created by the System Admin. Use your invitation link to activate your account.":"कर्मचारी खाते सिस्टम प्रशासक बनाते हैं। अपना खाता सक्रिय करने के लिए आमंत्रण लिंक का उपयोग करें।",
        "Activate your staff account":"अपना कर्मचारी खाता सक्रिय करें","Create a strong password to activate your GrievSathi staff account.":"GrievSathi कर्मचारी खाता सक्रिय करने के लिए मज़बूत पासवर्ड बनाएँ।","Create password":"पासवर्ड बनाएँ","Confirm password":"पासवर्ड की पुष्टि करें","At least 12 characters":"कम से कम 12 अक्षर","Enter the same password again":"वही पासवर्ड दोबारा दर्ज करें","Use at least 12 characters. Do not reuse a password from another service.":"कम से कम 12 अक्षरों का पासवर्ड रखें। किसी अन्य सेवा का पासवर्ड दोबारा उपयोग न करें।","Activating account...":"खाता सक्रिय हो रहा है...","Set password and continue":"पासवर्ड सेट करें और आगे बढ़ें","Return to login":"लॉगिन पर वापस जाएँ",
        "CITIZEN DASHBOARD":"नागरिक डैशबोर्ड","Your Voice Matters.":"आपकी आवाज़ मायने रखती है।","Report public issues, track your complaints and stay informed throughout the resolution process.":"सार्वजनिक समस्याएँ दर्ज करें, शिकायतों की स्थिति देखें और समाधान की पूरी प्रक्रिया से अपडेट रहें.",
        "Overview":"अवलोकन","A quick look at your grievance activity.":"आपकी शिकायतों की गतिविधि का संक्षिप्त विवरण।","Total Grievances":"कुल शिकायतें","All submitted complaints":"दर्ज की गई सभी शिकायतें","Pending":"लंबित","Awaiting action":"कार्रवाई की प्रतीक्षा में","In Progress":"प्रगति पर","Being worked on":"कार्य जारी है","Resolved":"समाधान हो गया","Successfully resolved":"सफलतापूर्वक हल किया गया","Recent Grievances":"हाल की शिकायतें","Your latest submissions":"आपकी हाल की शिकायतें","View all":"सभी देखें","No grievances yet":"अभी कोई शिकायत नहीं","Submit your first grievance and it will show up here.":"अपनी पहली शिकायत दर्ज करें। वह यहाँ दिखाई देगी।","Status Overview":"स्थिति का सारांश","Where your grievances stand":"आपकी शिकायतों की वर्तमान स्थिति","The chart appears once you have submitted a grievance.":"शिकायत दर्ज करने के बाद यहाँ चार्ट दिखाई देगा।","Your Grievance Rights":"शिकायतकर्ता के रूप में आपके अधिकार","Transparency and accountability matter.":"पारदर्शिता और जवाबदेही महत्वपूर्ण हैं।","Secure Complaints":"शिकायतों की सुरक्षा","Your complaint information is handled with care.":"आपकी शिकायत की जानकारी सावधानी से सुरक्षित रखी जाती है।","Transparent Tracking":"पारदर्शी ट्रैकिंग","Follow the progress of your grievance.":"अपनी शिकायत की प्रगति देखें।","Accountable Resolution":"जवाबदेह समाधान","Keep track of updates and resolution decisions.":"अपडेट और समाधान से जुड़े निर्णयों पर नज़र रखें।","Loading your grievances…":"आपकी शिकायतें लोड हो रही हैं…",
        "Administrator Dashboard":"प्रशासक डैशबोर्ड","System-wide view of grievances and performance.":"पूरे सिस्टम की शिकायतों और प्रदर्शन का अवलोकन।","Total Users":"कुल उपयोगकर्ता","Accounts in the database":"डेटाबेस में खाते","From the backend":"बैकएंड से","Marked resolved":"समाधान के रूप में चिह्नित","Open grievances":"खुली शिकायतें","Grievances by Department":"विभाग के अनुसार शिकायतें","Top departments by volume":"शिकायतों की संख्या के अनुसार प्रमुख विभाग","Grievances by Category":"श्रेणी के अनुसार शिकायतें","Top categories by volume":"शिकायतों की संख्या के अनुसार प्रमुख श्रेणियाँ","SLA Performance":"SLA प्रदर्शन","Within SLA":"SLA समय-सीमा के भीतर","Status Distribution":"स्थिति का वितरण","Recent Activity":"हाल की गतिविधि","Latest submissions":"हाल में दर्ज शिकायतें","No activity yet.":"अभी कोई गतिविधि नहीं।","Open full analytics":"पूरा विश्लेषण खोलें",
        "Department workspace": "विभाग कार्यक्षेत्र",
        "Department Admin Dashboard": "विभाग प्रशासक डैशबोर्ड",
        "Review incoming grievances, monitor officer workload, and approve completed work before citizen confirmation.": "नई शिकायतों की समीक्षा करें, अधिकारियों के कार्यभार पर नज़र रखें और नागरिक की पुष्टि से पहले पूरे किए गए कार्य को मंज़ूरी दें।",
        "Refresh queue": "सूची रीफ़्रेश करें",
        "Standalone submissions": "अलग से दर्ज शिकायतें",
        "Shared incidents": "सामूहिक घटनाएँ",
        "Assigned": "सौंपी गई",
        "Work in progress": "कार्य प्रगति पर",
        "Available officers": "उपलब्ध अधिकारी",
        "Pending approvals": "लंबित अनुमोदन",
        "Review": "समीक्षा",
        "Incoming department queue": "विभाग की आने वाली शिकायतें",
        "Individual reports that are not part of a confirmed shared incident appear here.": "ऐसी व्यक्तिगत शिकायतें यहाँ दिखाई देंगी जो किसी पुष्ट सामूहिक घटना का हिस्सा नहीं हैं।",
        "Officer availability and workload": "अधिकारी उपलब्धता और कार्यभार",
        "Active officers and registered officers awaiting activation are shown here. Pending officers receive their activation email when first assigned.": "सक्रिय अधिकारी और सक्रियण की प्रतीक्षा कर रहे पंजीकृत अधिकारी यहाँ दिखते हैं। लंबित अधिकारियों को पहली बार कार्य सौंपे जाने पर सक्रियण ईमेल भेजा जाता है।",
        "No officers in this department": "इस विभाग में कोई अधिकारी नहीं है",
        "Ask the System Admin to register officers for this department. They receive an activation email when assigned their first grievance.": "सिस्टम प्रशासक से इस विभाग के लिए अधिकारी पंजीकृत करने को कहें। पहली शिकायत सौंपे जाने पर उन्हें सक्रियण ईमेल मिलेगा।",
        "Grievance Officer": "शिकायत अधिकारी",
        "Pending activation": "सक्रियण लंबित",
        "active task(s)": "सक्रिय कार्य",
        "No grievances waiting for assignment": "सौंपे जाने के लिए कोई शिकायत प्रतीक्षा में नहीं",
        "New grievances selected for your department will appear here.": "आपके विभाग के लिए चुनी गई नई शिकायतें यहाँ दिखाई देंगी।",
        "Department approval required": "विभाग की मंज़ूरी आवश्यक",
        "Use the Resolution Approvals page to review completion evidence before citizen confirmation.": "नागरिक की पुष्टि से पहले कार्य-समापन के प्रमाण की समीक्षा करने के लिए समाधान अनुमोदन पृष्ठ खोलें।",
        "Waiting for citizen confirmation": "नागरिक की पुष्टि की प्रतीक्षा",
        "The department approved the officer's completion; citizens have been notified to confirm.": "विभाग ने अधिकारी के कार्य-समापन को मंज़ूरी दी है; नागरिकों को पुष्टि के लिए सूचित किया गया है।",
        "Subcategory:": "उपश्रेणी:",
        "Location:": "स्थान:",
        "Submitted:": "जमा किया:",
        "Officer:": "अधिकारी:",
        "Not assigned": "अभी आवंटित नहीं",
        "Sensitive grievance — the category policy requires human handling and identity protection.": "संवेदनशील शिकायत — श्रेणी नीति के अनुसार मानवीय समीक्षा और पहचान की सुरक्षा आवश्यक है।",
        "Assign to an available officer (lowest active workload first)": "उपलब्ध अधिकारी को सौंपें (सबसे कम सक्रिय कार्यभार वाले अधिकारी को पहले)",
        "Select available officer": "उपलब्ध अधिकारी चुनें",
        "Pending activation — email on assignment": "सक्रियण लंबित — आवंटन पर ईमेल भेजा जाएगा",
        "Reassign": "दोबारा आवंटित करें",
        "Assign officer": "अधिकारी आवंटित करें",
        "Assigned to": "आवंटित अधिकारी:",
        "Active workload:": "सक्रिय कार्यभार:",
        "Officer completion evidence submitted": "अधिकारी ने कार्य-समापन के प्रमाण जमा किए",
        "Open Resolution Approvals from the sidebar to review the completion details and any attached photos.": "समापन विवरण और संलग्न फ़ोटो की समीक्षा के लिए साइडबार से समाधान अनुमोदन खोलें।",
        "Open grievance details": "शिकायत का विवरण खोलें",
        "Loading your department queue…": "आपके विभाग की शिकायत सूची लोड हो रही है…",
        "Here is what needs your attention.": "यहाँ वे विषय हैं जिन पर आपका ध्यान आवश्यक है।",
        "Your work is grouped by shared incident below. Individual reports that are not part of a confirmed incident remain in the standalone queue.": "आपका काम नीचे साझा घटना के अनुसार समूहित है। किसी पुष्ट घटना का हिस्सा न होने वाली व्यक्तिगत शिकायतें अलग सूची में रहेंगी।",
        "View queue": "सूची देखें",
        "In your queue": "आपकी सूची में",
        "High Priority": "उच्च प्राथमिकता",
        "Open and high priority": "खुली और उच्च प्राथमिकता वाली",
        "SLA Warnings": "SLA चेतावनियाँ",
        "Breached or due within a day": "समय-सीमा पार या एक दिन में देय",
        "Needs created_at from the API": "API से created_at आवश्यक है",
        "High-Priority Standalone Grievances": "उच्च प्राथमिकता वाली अलग शिकायतें",
        "Open high-priority reports not grouped into a shared incident": "साझा घटना में समूहित न की गई खुली उच्च प्राथमिकता वाली शिकायतें",
        "No high-priority standalone items": "कोई अलग उच्च प्राथमिकता वाली शिकायत नहीं",
        "No ungrouped high-priority report is waiting in your queue.": "आपकी सूची में कोई बिना समूह वाली उच्च प्राथमिकता शिकायत प्रतीक्षा में नहीं है।",
        "SLA Breach Warnings": "SLA समय-सीमा चेतावनियाँ",
        "SLA countdowns need a submission timestamp, which the grievance API doesn't return yet.": "SLA उलटी गिनती के लिए जमा करने का समय आवश्यक है, जो शिकायत API अभी नहीं भेजती।",
        "No SLA risks right now.": "अभी कोई SLA जोखिम नहीं है।",
        "SLA breached": "SLA समय-सीमा पार",
        "Due within a day": "एक दिन के भीतर देय",
        "Your assigned workload": "आपको सौंपा गया कार्यभार",
        "Open Assigned Grievances to review case details, start work, upload before-and-after proof photos and submit completion for citizen verification.": "मामले का विवरण देखने, काम शुरू करने, पहले और बाद के प्रमाण फ़ोटो अपलोड करने और नागरिक सत्यापन के लिए काम पूरा होने की जानकारी जमा करने हेतु सौंपी गई शिकायतें खोलें।"
    },
    mr: {
        "Language":"भाषा","Select language":"भाषा निवडा","English":"इंग्रजी","Hindi":"हिंदी","Marathi":"मराठी",
        "Smart Grievance Redressal Platform":"स्मार्ट तक्रार निवारण प्लॅटफॉर्म","Smart Grievance Platform":"स्मार्ट तक्रार प्लॅटफॉर्म",
        "Your voice matters.":"तुमचा आवाज महत्त्वाचा आहे.","We're here to help.":"आम्ही मदतीसाठी येथे आहोत.",
        "Report public issues, follow every step of the resolution, and hold departments accountable — all in one place.":"सार्वजनिक समस्या नोंदवा, निवारणाच्या प्रत्येक टप्प्याचा मागोवा घ्या आणि विभागांची जबाबदारी निश्चित करा — हे सर्व एकाच ठिकाणी.",
        "Policy-driven routing to the right department":"धोरणानुसार योग्य विभागाकडे तक्रार पाठवणे","Transparent tracking with SLA visibility":"SLA कालमर्यादेसह पारदर्शक मागोवा","AI-assisted grievance processing":"AI-सहाय्यित तक्रार प्रक्रिया",
        "Citizen":"नागरिक","System Admin":"सिस्टम प्रशासक","Department Admin":"विभाग प्रशासक","Officer":"अधिकारी","System Administrator":"सिस्टम प्रशासक",
        "Menu":"मेनू","Logout":"लॉग आउट","Dashboard":"डॅशबोर्ड","Submit Grievance":"तक्रार नोंदवा","My Grievances":"माझ्या तक्रारी","Track Grievance":"तक्रारीचा मागोवा घ्या","Notifications":"सूचना","Profile & Settings":"प्रोफाइल आणि सेटिंग्ज",
        "Resolution Approvals":"निवारण मंजुरी","Assigned Grievances":"नेमून दिलेल्या तक्रारी","Resolution Management":"निवारण व्यवस्थापन","All Grievances":"सर्व तक्रारी","Human Review Centre":"मानवी पुनरावलोकन केंद्र","Manage Users":"वापरकर्ता व्यवस्थापन","Manage Departments":"विभाग व्यवस्थापन","Manage Categories":"श्रेणी व्यवस्थापन","Analytics & Reports":"विश्लेषण आणि अहवाल","AI Workflow":"AI कार्यप्रवाह",
        "Welcome to your citizen portal":"तुमच्या नागरिक पोर्टलमध्ये स्वागत आहे","Department administration workspace":"विभाग प्रशासन कार्यक्षेत्र","Officer workspace":"अधिकारी कार्यक्षेत्र","System administration console":"सिस्टम प्रशासन कन्सोल",
        "Choose your login":"तुमचा लॉगिन प्रकार निवडा","Select the account type you want to use to continue to GrievSathi.":"GrievSathi वर पुढे जाण्यासाठी तुमचा खाते प्रकार निवडा.",
        "Report a public issue and track your grievances.":"सार्वजनिक समस्या नोंदवा आणि तुमच्या तक्रारींचा मागोवा घ्या.","Manage the platform, departments and staff accounts.":"प्लॅटफॉर्म, विभाग आणि कर्मचारी खात्यांचे व्यवस्थापन करा.","Manage your department's grievance queue and officers.":"तुमच्या विभागाच्या तक्रारी आणि अधिकाऱ्यांचे व्यवस्थापन करा.","View assigned grievances and update their progress.":"तुम्हाला नेमून दिलेल्या तक्रारी पहा आणि त्यांची प्रगती अद्ययावत करा.",
        "Staff accounts are created by the System Admin. If you are an official, use the login page matching your assigned role.":"कर्मचारी खाती सिस्टम प्रशासक तयार करतो. अधिकाऱ्यांनी त्यांच्या नेमून दिलेल्या भूमिकेनुसार लॉगिन करावे.",
        "Citizen Login":"नागरिक लॉगिन","System Admin Login":"सिस्टम प्रशासक लॉगिन","Department Admin Login":"विभाग प्रशासक लॉगिन","Officer Login":"अधिकारी लॉगिन",
        "Sign in to submit and track your grievances.":"तक्रारी नोंदवण्यासाठी आणि त्यांचा मागोवा घेण्यासाठी लॉगिन करा.","Authorized platform administration access.":"फक्त अधिकृत प्लॅटफॉर्म प्रशासकांसाठी प्रवेश.","Access your assigned department workspace.":"तुमच्या विभागाच्या कार्यक्षेत्रात प्रवेश करा.","Access grievances assigned to you.":"तुम्हाला नेमून दिलेल्या तक्रारी पहा.",
        "Use your verified Google account to continue.":"पुढे जाण्यासाठी तुमचे सत्यापित Google खाते वापरा.","Use your administrator email and password.":"तुमचा प्रशासक ईमेल आणि पासवर्ड वापरा.","Use the official credentials provided by your System Admin.":"सिस्टम प्रशासकाने दिलेली अधिकृत लॉगिन माहिती वापरा.","Use the official credentials provided by your department.":"तुमच्या विभागाने दिलेली अधिकृत लॉगिन माहिती वापरा.",
        "Change account type":"खाते प्रकार बदला","Secure citizen access":"सुरक्षित नागरिक प्रवेश","Official email address":"अधिकृत ईमेल पत्ता","Password":"पासवर्ड","Your account password":"तुमच्या खात्याचा पासवर्ड","Continue":"पुढे जा","Loading...":"लोड होत आहे...","Signing you in...":"तुम्हाला लॉगिन केले जात आहे...","Signing in...":"लॉगिन होत आहे...",
        "Staff accounts are created by the System Admin. Use your invitation link to activate your account.":"कर्मचारी खाती सिस्टम प्रशासक तयार करतो. खाते सक्रिय करण्यासाठी आमंत्रण लिंक वापरा.","Activate your staff account":"तुमचे कर्मचारी खाते सक्रिय करा","Create a strong password to activate your GrievSathi staff account.":"GrievSathi कर्मचारी खाते सक्रिय करण्यासाठी मजबूत पासवर्ड तयार करा.","Create password":"पासवर्ड तयार करा","Confirm password":"पासवर्डची पुष्टी करा","At least 12 characters":"किमान १२ अक्षरे","Enter the same password again":"तोच पासवर्ड पुन्हा टाका","Use at least 12 characters. Do not reuse a password from another service.":"किमान १२ अक्षरांचा पासवर्ड वापरा. दुसऱ्या सेवेमधील पासवर्ड पुन्हा वापरू नका.","Activating account...":"खाते सक्रिय होत आहे...","Set password and continue":"पासवर्ड सेट करा आणि पुढे जा","Return to login":"लॉगिनवर परत जा",
        "CITIZEN DASHBOARD":"नागरिक डॅशबोर्ड","Your Voice Matters.":"तुमचा आवाज महत्त्वाचा आहे.","Report public issues, track your complaints and stay informed throughout the resolution process.":"सार्वजनिक समस्या नोंदवा, तक्रारींचा मागोवा घ्या आणि निवारण प्रक्रियेतील प्रत्येक टप्प्याची माहिती मिळवा.",
        "Overview":"आढावा","A quick look at your grievance activity.":"तुमच्या तक्रारींच्या कामकाजाचा थोडक्यात आढावा.","Total Grievances":"एकूण तक्रारी","All submitted complaints":"नोंदवलेल्या सर्व तक्रारी","Pending":"प्रलंबित","Awaiting action":"कारवाईच्या प्रतीक्षेत","In Progress":"प्रगतीपथावर","Being worked on":"काम सुरू आहे","Resolved":"निराकरण झाले","Successfully resolved":"यशस्वीरीत्या सोडवले","Recent Grievances":"अलीकडील तक्रारी","Your latest submissions":"तुमच्या अलीकडील तक्रारी","View all":"सर्व पहा","No grievances yet":"अजून तक्रारी नाहीत","Submit your first grievance and it will show up here.":"तुमची पहिली तक्रार नोंदवा. ती येथे दिसेल.","Status Overview":"स्थितीचा आढावा","Where your grievances stand":"तुमच्या तक्रारींची सद्यस्थिती","The chart appears once you have submitted a grievance.":"तक्रार नोंदवल्यानंतर येथे आलेख दिसेल.","Your Grievance Rights":"तक्रारदार म्हणून तुमचे अधिकार","Transparency and accountability matter.":"पारदर्शकता आणि जबाबदारी महत्त्वाची आहे.","Secure Complaints":"तक्रारींची सुरक्षितता","Your complaint information is handled with care.":"तुमच्या तक्रारीची माहिती काळजीपूर्वक हाताळली जाते.","Transparent Tracking":"पारदर्शक मागोवा","Follow the progress of your grievance.":"तुमच्या तक्रारीची प्रगती पाहा.","Accountable Resolution":"जबाबदार निवारण","Keep track of updates and resolution decisions.":"अद्यतने आणि निवारणाच्या निर्णयांचा मागोवा ठेवा.","Loading your grievances…":"तुमच्या तक्रारी लोड होत आहेत…",
        "Administrator Dashboard":"प्रशासक डॅशबोर्ड","System-wide view of grievances and performance.":"संपूर्ण प्रणालीतील तक्रारी आणि कामगिरीचा आढावा.","Total Users":"एकूण वापरकर्ते","Accounts in the database":"डेटाबेसमधील खाती","From the backend":"बॅकएंडमधून","Marked resolved":"निराकरण झाले म्हणून नोंद","Open grievances":"प्रलंबित तक्रारी","Grievances by Department":"विभागनिहाय तक्रारी","Top departments by volume":"तक्रारींच्या संख्येनुसार प्रमुख विभाग","Grievances by Category":"श्रेणीनुसार तक्रारी","Top categories by volume":"तक्रारींच्या संख्येनुसार प्रमुख श्रेणी","SLA Performance":"SLA कामगिरी","Within SLA":"SLA कालमर्यादेत","Status Distribution":"स्थितीचे वितरण","Recent Activity":"अलीकडील कामकाज","Latest submissions":"अलीकडे नोंदवलेल्या तक्रारी","No activity yet.":"अजून कोणतेही कामकाज नाही.","Open full analytics":"संपूर्ण विश्लेषण उघडा",
        "Department workspace": "विभाग कार्यक्षेत्र",
        "Department Admin Dashboard": "विभाग प्रशासक डॅशबोर्ड",
        "Review incoming grievances, monitor officer workload, and approve completed work before citizen confirmation.": "नवीन तक्रारी तपासा, अधिकाऱ्यांच्या कामाचा आढावा घ्या आणि नागरिकांच्या पुष्टीपूर्वी पूर्ण कामास मंजुरी द्या.",
        "Refresh queue": "यादी रिफ्रेश करा",
        "Standalone submissions": "स्वतंत्रपणे नोंदवलेल्या तक्रारी",
        "Shared incidents": "सामायिक घटना",
        "Assigned": "नेमून दिलेले",
        "Work in progress": "काम सुरू आहे",
        "Available officers": "उपलब्ध अधिकारी",
        "Pending approvals": "प्रलंबित मंजुरी",
        "Review": "पुनरावलोकन",
        "Incoming department queue": "विभागाकडे आलेल्या तक्रारी",
        "Individual reports that are not part of a confirmed shared incident appear here.": "पुष्टी झालेल्या सामायिक घटनेचा भाग नसलेल्या स्वतंत्र तक्रारी येथे दिसतील.",
        "Officer availability and workload": "अधिकाऱ्यांची उपलब्धता आणि कामाचा ताण",
        "Active officers and registered officers awaiting activation are shown here. Pending officers receive their activation email when first assigned.": "सक्रिय अधिकारी आणि सक्रियतेच्या प्रतीक्षेत असलेले नोंदणीकृत अधिकारी येथे दिसतात. प्रलंबित अधिकाऱ्यांना पहिले काम दिल्यावर सक्रियतेचा ईमेल मिळतो.",
        "No officers in this department": "या विभागात अधिकारी नाहीत",
        "Ask the System Admin to register officers for this department. They receive an activation email when assigned their first grievance.": "या विभागासाठी अधिकारी नोंदवण्याची विनंती सिस्टम प्रशासकाला करा. पहिली तक्रार दिल्यावर त्यांना सक्रियतेचा ईमेल मिळेल.",
        "Grievance Officer": "तक्रार अधिकारी",
        "Pending activation": "सक्रियता प्रलंबित",
        "active task(s)": "सक्रिय कामे",
        "No grievances waiting for assignment": "वाटपासाठी तक्रारी प्रतीक्षेत नाहीत",
        "New grievances selected for your department will appear here.": "तुमच्या विभागासाठी निवडलेल्या नवीन तक्रारी येथे दिसतील.",
        "Department approval required": "विभागाची मंजुरी आवश्यक",
        "Use the Resolution Approvals page to review completion evidence before citizen confirmation.": "नागरिकांच्या पुष्टीपूर्वी काम पूर्ण झाल्याचे पुरावे तपासण्यासाठी निवारण मंजुरी पृष्ठ वापरा.",
        "Waiting for citizen confirmation": "नागरिकांच्या पुष्टीची प्रतीक्षा",
        "The department approved the officer's completion; citizens have been notified to confirm.": "विभागाने अधिकाऱ्याच्या कामास मंजुरी दिली आहे; पुष्टीसाठी नागरिकांना कळवले आहे.",
        "Subcategory:": "उपश्रेणी:",
        "Location:": "ठिकाण:",
        "Submitted:": "सादर केले:",
        "Officer:": "अधिकारी:",
        "Not assigned": "अद्याप नेमलेले नाही",
        "Sensitive grievance — the category policy requires human handling and identity protection.": "संवेदनशील तक्रार — श्रेणी धोरणानुसार मानवी तपासणी आणि ओळखीचे संरक्षण आवश्यक आहे.",
        "Assign to an available officer (lowest active workload first)": "उपलब्ध अधिकाऱ्याला द्या (सर्वात कमी सक्रिय काम असलेल्या अधिकाऱ्याला प्रथम)",
        "Select available officer": "उपलब्ध अधिकारी निवडा",
        "Pending activation — email on assignment": "सक्रियता प्रलंबित — काम दिल्यावर ईमेल जाईल",
        "Reassign": "पुन्हा नेमून द्या",
        "Assign officer": "अधिकारी नेमा",
        "Assigned to": "यांना नेमले:",
        "Active workload:": "सक्रिय कामे:",
        "Officer completion evidence submitted": "अधिकाऱ्याने काम पूर्णत्वाचे पुरावे सादर केले",
        "Open Resolution Approvals from the sidebar to review the completion details and any attached photos.": "काम पूर्णत्वाचे तपशील आणि जोडलेले फोटो तपासण्यासाठी साइडबारमधून निवारण मंजुरी उघडा.",
        "Open grievance details": "तक्रारीचा तपशील उघडा",
        "Loading your department queue…": "तुमच्या विभागाच्या तक्रारींची यादी लोड होत आहे…",
        "Here is what needs your attention.": "तुमच्या लक्ष देण्याची गरज असलेल्या बाबी येथे आहेत.",
        "Your work is grouped by shared incident below. Individual reports that are not part of a confirmed incident remain in the standalone queue.": "तुमचे काम खाली सामायिक घटनेनुसार गटबद्ध केले आहे. पुष्टी झालेल्या घटनेचा भाग नसलेल्या स्वतंत्र तक्रारी स्वतंत्र यादीत राहतात.",
        "View queue": "यादी पहा",
        "In your queue": "तुमच्या यादीत",
        "High Priority": "उच्च प्राधान्य",
        "Open and high priority": "खुल्या आणि उच्च प्राधान्याच्या",
        "SLA Warnings": "SLA सूचना",
        "Breached or due within a day": "कालमर्यादा ओलांडली किंवा एका दिवसात देय",
        "Needs created_at from the API": "API मधून created_at आवश्यक",
        "High-Priority Standalone Grievances": "उच्च प्राधान्याच्या स्वतंत्र तक्रारी",
        "Open high-priority reports not grouped into a shared incident": "सामायिक घटनेत गटबद्ध नसलेल्या खुल्या उच्च प्राधान्याच्या तक्रारी",
        "No high-priority standalone items": "उच्च प्राधान्याच्या स्वतंत्र तक्रारी नाहीत",
        "No ungrouped high-priority report is waiting in your queue.": "तुमच्या यादीत गटबद्ध न केलेली उच्च प्राधान्याची तक्रार प्रतीक्षेत नाही.",
        "SLA Breach Warnings": "SLA कालमर्यादा सूचना",
        "SLA countdowns need a submission timestamp, which the grievance API doesn't return yet.": "SLA उलट गणनेसाठी तक्रार सादर करण्याची वेळ आवश्यक आहे; ती माहिती grievance API अद्याप देत नाही.",
        "No SLA risks right now.": "सध्या SLA चा धोका नाही.",
        "SLA breached": "SLA कालमर्यादा ओलांडली",
        "Due within a day": "एका दिवसात देय",
        "Your assigned workload": "तुम्हाला दिलेले काम",
        "Open Assigned Grievances to review case details, start work, upload before-and-after proof photos and submit completion for citizen verification.": "तक्रारीचा तपशील पाहण्यासाठी, काम सुरू करण्यासाठी, आधीचे व नंतरचे पुरावे अपलोड करण्यासाठी आणि नागरिकांच्या पडताळणीसाठी काम पूर्ण झाल्याची माहिती पाठवण्यासाठी नेमून दिलेल्या तक्रारी उघडा."
    }
};

export function translate(language, key) {
    if (language === "en" || !key) return key;
    return CATALOG[language]?.[key] || key;
}

const LocaleContext = createContext(null);
const STORAGE_KEY = "grievsathi_language";
const VALID_LANGUAGES = new Set(SUPPORTED_LANGUAGES.map((item) => item.value));

function getInitialLanguage() {
    try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        return VALID_LANGUAGES.has(saved) ? saved : "en";
    } catch {
        return "en";
    }
}

export function LocaleProvider({ children }) {
    const { user } = useAuth();
    const [language, setLanguageState] = useState(getInitialLanguage);

    const setLanguage = useCallback((nextLanguage) => {
        if (!VALID_LANGUAGES.has(nextLanguage)) return;
        setLanguageState(nextLanguage);
        try {
            window.localStorage.setItem(STORAGE_KEY, nextLanguage);
        } catch {
            // The in-memory selection still works when browser storage is unavailable.
        }
    }, []);

    useEffect(() => {
        if (!user?.preferredLanguage || !VALID_LANGUAGES.has(user.preferredLanguage)) return;
        try {
            if (!window.localStorage.getItem(STORAGE_KEY)) setLanguage(user.preferredLanguage);
        } catch {
            setLanguage(user.preferredLanguage);
        }
    }, [user?.id, user?.preferredLanguage, setLanguage]);

    useEffect(() => {
        document.documentElement.lang = language;
        document.documentElement.dataset.language = language;
    }, [language]);

    const t = useCallback((key) => translate(language, key), [language]);
    const value = useMemo(
        () => ({ language, setLanguage, t, languages: SUPPORTED_LANGUAGES }),
        [language, setLanguage, t]
    );

    return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useLocale() {
    const context = useContext(LocaleContext);
    if (!context) throw new Error("useLocale must be used inside LocaleProvider");
    return context;
}

export function LanguageSwitcher() {
    const { language, setLanguage, t, languages } = useLocale();

    return (
        <div role="group" aria-label={t("Select language")} className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white p-1 shadow-sm">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-50 text-slate-500" aria-hidden="true"><Globe2 size={15} /></span>
            {languages.map((item) => {
                const active = language === item.value;
                return (
                    <button
                        key={item.value}
                        type="button"
                        onClick={() => setLanguage(item.value)}
                        aria-label={item.label}
                        aria-pressed={active}
                        title={t(item.label)}
                        className={"min-w-9 rounded-full px-2.5 py-2 text-xs font-bold transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage focus-visible:ring-offset-1 " + (active ? "bg-sage text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-sage")}
                    >{item.short}</button>
                );
            })}
        </div>
    );
}
