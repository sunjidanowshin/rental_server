***Assignment 9 \- Category: 003***

***Requirement Video:*** **[B14-A9-C003.mp4](https://drive.google.com/file/d/1XezoIxj3lUOYInq6P-UYDu1HYD2U4cOO/view?usp=drive_link)**

---

**Assignment 9-Category:003**  
**Dear Candidates,**  
We are pleased to inform you that you have successfully passed the first round of the selection process\!\! 🎉   
Your application and skills have impressed us, and we are excited to move forward with you in the next stages. We are excited to have you explore this opportunity with us. This project is designed to assess your skills, creativity, and problem-solving abilities. It will help us understand how you approach challenges and your ability to deliver high-quality solutions.

Project Name: Equipment Rental Platform

## **Project Objective**

The Equipment Rental Platform allows equipment owners to list their equipment for rent and enables customers to browse, book, and rent equipment for a specific period. The system includes equipment management, rental booking, secure online payments, and administrative management.

The platform connects equipment owners and customers through a transparent and secure rental marketplace where users can easily find and rent equipment based on their requirements.

#### Ensure the Following things to get 100% mark ( No mark will contain) 

* Include at least 20 meaningful commits on the client side & 12 meaningful commits on the server side with descriptive messages.  
* Include a README file with the project name, purpose, live URL, key features, and any npm packages you have used.  
* Secure Frontend configuration keys using environment variables.  
* Secure your MongoDB credentials using the environment variable.  
* Create a design that encourages recruiters. Color contrast should please the eye & ensure that the website has proper alignment, space, and the website does not express gobindo design.   
* If we found your project similar to any project of your module / conceptual / assignment. You will get 0  and may miss the chance of any upcoming reward. 

#### Deployment Guideline

If your Deployment is not okay you will get 0 and may miss the chance of our upcoming rewards. 

* Ensure that your server is working perfectly on production and not throwing any **CORS / 404 / 504** Errors.    
* Ensure that your Live Link is working perfectly and that it is not showing errors on Landing in your system.    
* ⚠️ ensure that the page doesn't throw any error on reloading from any routes.    
* ⚠️ Logged in User must not  redirect to Login on reloading any private route 

## **Layout & Page Structure**

The main section is dynamic and updates according to route changes.

* Header  
* Dynamic Content  
* Footer

## **Authentication & Authorization**

User Registration:

You have to use password and email-based authentication to register. The Register page will have:

* Name  
* Email  
* Photo (direct image link or imgbb upload)  
* Password  
* A link that will redirect to the Login page.  
  * For password validation, you need to follow this: must have an uppercase letter, a lowercase letter, and a length of at least 6 characters.  
  * If any of these requirements isn't fulfilled, show an error message/toast.  
  * After successful login or registration, show a toast/SweetAlert.

User Login:

* Implement JWT-based authentication.  
* Generate access token upon successful login to manage user sessions securely.  
* Implement Google social login.  
* By default, users registering through Google should receive the Customer role.  
* A link that will redirect to the Register page.

Role-Based Access Control (RBAC):

**Roles:**

* Customer  
* Owner  
* Admin  
* Implement middleware to check user roles and permissions.  
* Protect private routes and API endpoints based on role permissions.  
* Only authorized users can access their respective dashboard features.

💡Don’t implement email verification or the forget password method, as it will inconvenience the examiner. If you want, you can add these after receiving the assignment result.

## **Main Tasks**

1. ### **Home Page (Public Route)**

   Navbar  
   Contains:  
* Logo  
* Website Name  
* Home  
* All Equipment  
* About us (optional)  
* Contact Us (optional)  
* How it work (optional)  
* Login  
* Register  
* Dashboard (if logged in)  
* Logout (if logged in)  
  **Banner Section**  
  The banner should include a high-quality image, an attractive title, and a short description explaining the platform's purpose.  
  **Featured Equipment Section**  
* Display 6 approved equipment items using [MongoDB limit](https://www.mongodb.com/docs/manual/reference/operator/aggregation/limit/).  
* Show equipment information in a card layout.  
* If the user is not logged in, clicking View Details redirects to Login.  
* If logged in, redirect to the Equipment Details Page.  
  **Categories Section**  
  Display popular equipment categories such as:  
* Construction Equipment  
* Photography Equipment  
* Vehicles & Transportation  
* Agriculture Equipment  
* Electronics  
* Event Equipment  
  **Why Choose Us Section**  
  Create a meaningful section highlighting platform benefits, such as affordable rental prices, verified equipment owners, flexible rental periods, and secure payments.  
  **Customer Reviews Section**  
- Show at least 4 reviews.  
- Display customer name, rating, and review comments.  
  **Extra Sections**  
  Add at least 2 relevant sections.  
  Examples:  
* Popular Equipment  
* Recently Added Equipment  
* How It Works  
* Trusted Equipment Owners  
  **Animation Requirement**  
  Use Framer Motion in:  
1. Banner  
2. Featured Equipment  
3. Categories Section  
4. Review Section (optional)  
5. Extra Sections (optional)  
   

2. ### **Equipment Details Page (Private Route)**

   Display detailed information about a specific equipment item.  
   Equipment Information:  
* Equipment Name  
* Description  
* Category  
* Rental Price  
* Rental Type (Daily, Weekly, Monthly)  
* Location  
* Available Quantity  
* Equipment Image  
* Owner Information  
* Rental Terms and Conditions  
  **Add to Favorites**  
- Customers can add equipment to their favorites list.  
- Save favorite equipment in the database.  
- Display saved items in the Customer Dashboard.  
- Customers can remove items from favorites.  
  **Book Equipment**  
  Clicking Book Now opens a booking modal.  
  Fields:  
* Rental Start Date  
* Rental End Date  
* Required Quantity  
* Contact Number  
* Delivery Address  
* Additional Notes  
  After confirmation:  
* Calculate the total rental amount based on rental duration and quantity.  
* Check equipment availability.  
* Redirect the customer to the payment page.  
  **Payment**  
* Integrate Stripe Payment Gateway.  
* Complete payment securely.  
* Use Stripe.  
* After successful payment, create the booking record and save transaction information.  
* Redirect the customer to the payment success page.

*When a Renter confirms a rental booking, they should be redirected to Stripe Checkout to complete the payment. After successful payment, automatically update the rental booking's payment status and record the transaction details in the payments collection.*

3. ### **All Equipment Page (Public Route)**

   Display all approved equipment in a 3-column grid layout using equipment cards.  
   Each card should display:  
* Equipment Image  
* Equipment Name  
* Category  
* Rental Price  
* Rental Type  
* Location  
* Availability Status  
* View Details Button  
  Search:  
  Search by:  
* Equipment Name  
* Location  
  Filters:  
* Equipment Category  
* Rental Type  
* Price Range  
* Availability  
  Sorting:  
* Price Low to High  
* Price High to Low  
* Recently Added  
  Backend filtering and sorting are required.

## **Customer Dashboard (Private Route)**

Routes:

1. My Rentals  
2. Favorites  
3. Profile

4. **My Rentals**  
   Display all rental bookings of the currently logged-in customer in a table format.  
   Columns:  
* Equipment Name  
* Rental Start Date  
* Rental End Date  
* Booking Date  
* Total Amount  
* Payment Status  
* Booking Status  
    
5. **Favorites**  
   Display all currently logged-in customer's favorite equipment in a table format.  
   Actions:  
- View Details  
- Remove Favorite  
    
6. **Profile**  
   Every logged-in user (Customer, Owner, Admin) should have a Profile Page.  
   Profile information:  
* Name  
* Email  
* Profile Image  
* Phone Number  
* Address  
  Users can update their profile information.

## **Owner Dashboard (Private Route)**

Routes:

1. Add Equipment  
2. My Equipment  
3. My Equipment Rental  
4. My Profile  
   

7. ### **Add Equipment**

   Owners can add new equipment for rent.  
   Fields:  
* Equipment Name  
* Description  
* Category (Dropdown)  
* Location  
* Rental Price  
* Rental Type (Daily, Weekly, Monthly)  
* Available Quantity  
* Equipment Condition  
* Brand  
* Model  
* Equipment Image (Image Upload using imgbb)   
* Rental Terms and Conditions  
* Status (Pending)  
* Owner Information

8. ### **My Equipment**

   Display all equipment added by the currently logged-in owner in a table format.  
   Columns:  
* Equipment Name  
* Category  
* Rental Price  
* Available Quantity  
* Status (default pending)  
  Actions:  
- Update  
- Delete  
- View Details


9. ### **My Equipment Rental**

   Display all equipment rental for the currently logged-in owner's equipment in a table format.  
   Columns:  
* Customer Information  
* Equipment Information  
* Rental Duration  
* Required Quantity  
* Booking Amount  
* Payment Status  
* Booking Status

## **Admin Dashboard (Private Route)**

Routes:

1. All Users  
2. All Equipment  
3. All Rentals  
4. My Profile  
   

10. ### **All Users**

    Display all registered users in a table format.  
    Information:  
* Name  
* Email  
* Role  
* Registration Date  
  Actions:  
- Change Role (Customer, Owner, Admin)  
- Manage Users  
  Backend implementation is required.

11. ### **All Equipment**

    Display all equipment items in a table format.  
    Actions:  
* Approve  
* Reject  
* Update  
* Delete  
  Status:  
* Pending  
* Approved  
* Rejected


12. ### **All Rentals**

    Display all rental booking records in a table format.  
    Information:  
* Customer Information  
* Owner Information  
* Equipment Name  
* Rental Duration  
* Booking Amount  
* Payment Status  
* Booking Status  
  Admin can monitor and manage all rental activities.

#### **Additional** 

* Add Requirement for Loading Page   
* Add Requirement for Error Page  
* Other requirements 


**UI Design Requirements:** 

* **Unique Design:** First, decide what kind of website you want to make. Then, search online or check out websites like ThemeForest to get ideas for the design. But remember, your website idea shouldn't be similar to any projects you've done before or to any examples in our modules or conceptual sessions.  
* You can also look for free resources on [blogs](https://bootcamp.uxdesign.cc/free-images-and-resources-collection-for-website-c77f2fc46ce5) to help with your website. 

1. Keep the main heading style (font, size, color) consistent across all sections.

2. Keep paragraph spacing balanced and text easily readable.  
3. Maintain uniform image sizes and spacing.

     4\.   Use the same button style as on the home page.

5. Ensure good spacing and proper alignment.  
6. Navbar, Keep the heading/logo same style and size as on the home page.  
7. Use a grid layout with equal image sizes.  
8. Keep all cards equal height and width (especially in services, projects, or products section)  
9. Use the new X logo instead of the old Twitter bird to match the latest rebrand  
10. Responsiveness: Make it responsive for all devices, including mobile, tablet, and desktop views. 

**Dashboard UI Requirements:** 

* Responsive design for mobile and tablet screens  
* Consistent color theme  
* Full-width dashboard  
* Charts and graphs for quick data visualization  
* User profile section

Resources: 

* [https\://uiverse.io/](https://uiverse.io/)   
* [https\://devmeetsdevs.com/](https://devmeetsdevs.com/)   
* [https\://bootcamp.uxdesign.cc/free-images-and-resources-collection-for-website-c77f2fc46ce5](https://bootcamp.uxdesign.cc/free-images-and-resources-collection-for-website-c77f2fc46ce5)   
* [https\://themeforest.net/?srsltid=AfmBOopTj6PNz51iuV2YJXUtBP8nt19\_zT5LG2dToAjIHQqzNCzregn0](https://themeforest.net/?srsltid=AfmBOopTj6PNz51iuV2YJXUtBP8nt19_zT5LG2dToAjIHQqzNCzregn0)   
* [https\://codecanyon.net/?srsltid=AfmBOooRoUfeK7lOROpchCuA4hPVj5P9WRmtDQJ9K0E6Yhf4VTrHhXKt](https://codecanyon.net/?srsltid=AfmBOooRoUfeK7lOROpchCuA4hPVj5P9WRmtDQJ9K0E6Yhf4VTrHhXKt) 

**Challenges Part**

### **Challenge 1: Server-Side Search, Filter on All Equipment**

\- Implement dynamic server-side search and filtering on the All Equipment page. Customers should be able to search equipment by title or category, filter equipment by category and availability

**Challenge 2: JWT Token Verification & Role-Based Middlewares**

\- Secure your backend API routes by verifying JWT tokens and implementing role-based access control using custom Express middlewares: verifyToken, verifyRenter, verifyOwner, and verifyAdmin. Ensure that Renters, Equipment Owners, and Admins can only access the routes and perform the actions permitted for their roles.

### **Challenge 3: Admin & Owner Dashboard Analytics**

Implement dynamic Dashboard Analytics for both Admin and Equipment Owners. Admins can monitor overall platform performance, while Equipment Owners can track their individual rental business performance.

- Admin Analytics: Calculate data from users, equipment, bookings, and payments collections, including total users, total equipment, total bookings, pending approvals, completed rentals, total revenue, and monthly booking statistics.  
    
- Owner Analytics: Calculate data from the owner's equipment, bookings, and payments records, including total listed equipment, completed rentals, total earnings, and monthly earnings.

**Tech Stack:**   
**FrontEnd:** 

- Next JS(APP Router)   
- Hero UI/Daisy UI/ ShadCn UI   
- TypeScript/ JavaScript 


**Authentication & Authorization:** 

- BetterAuth   
- MongoDB Adapter   
- JWT with Role Based Authentication

**Backend**: 

- Express JS   
- MongoDB   
- TypeScript( If you have enough Knowledge)/ JavaScript


**Payment Method:** 

- Stripe

#### 

#### **What to Submit**

Admin Email:   
Admin Password:   
Live Site Link :   
Github Repository ( **server** ) :   
Github Repository ( **client**  ) : 

#### **Optional Requirement Guideline** 

1\. Pagination: Implement pagination on the All Equipment page and Booking History page to display data in smaller, manageable sections.

2\. Theme Toggle: Add Dark Mode and Light Mode functionality with a theme toggle button. Save the user's preferred theme using Local Storage.

3\. Automated Booking Status Update (Cron Job): Implement a scheduled cron job using [`node-cron`](https://www.npmjs.com/package/node-cron) to automatically update booking statuses when the rental end date has passed.

4\. Email Notifications: Send automated email notifications to Renters and Equipment Owners when a booking is completed.

