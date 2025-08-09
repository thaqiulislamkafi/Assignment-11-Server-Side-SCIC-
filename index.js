require('dotenv').config()
const express = require('express')
const cors = require('cors')
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb')

const port = process.env.PORT || 3000

const app = express()
const jwt = require('jsonwebtoken')
const cookieParser = require('cookie-parser')

const admin = require("firebase-admin");

const decoded = Buffer.from(process.env.JWT_Key,'base64').toString('utf8')
const serviceAccount = JSON.parse(decoded) ;

// const readFile = require('fs/promises')

app.use(
	cors({
		origin: [
			'http://localhost:5173',
			'https://thaqiulislamkafi-assignment-11.netlify.app',
		],
		credentials: true,
	}),
)



admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});


app.use(express.json())
app.use(cookieParser())

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@sabas.xjgdn.mongodb.net/?retryWrites=true&w=majority&appName=sabas`

let today = new Date()
today = today.toISOString().split('T')[0]

console.log(today)

const client = new MongoClient(uri, {
	serverApi: {
		version: ServerApiVersion.v1,
		strict: true,
		deprecationErrors: true,
	},
})

const verifyToken = (req, res, next) => {
	const token = req?.cookies?.token
	// console.log(token)
	if (!token) return res.status(401).send({ messege: 'unauthorized' })

	jwt.verify(token, process.env.JWT_Key, (error, decoded) => {
		if (error) return res.status(401).send({ messege: 'unauthorized' })

		req.decoded = decoded

		next()
	})
}

const verifyFirebaseToken = async (req, res, next) => {

	const authHeader = req.headers?.authorization;
	
	if (!authHeader || !authHeader.startsWith('Bearer '))
	  return res.status(401).send({ messege: 'unauthorized access' })
  
	try {
	  const token = authHeader.split(' ')[1];
	  const decoded = await admin.auth().verifyIdToken(token);
	  req.decoded = decoded;
	  next() ;
	}
	catch(error) {
	  return res.status(401).send({messege : 'unauthorized access'})
	}
  
  }

const verifyEmail = (req, res, next) => {
	const email = req.query.email
	// const mail
	if (req.decoded.email != email) {
		return res.status(403).send({ messege: 'forbidden access' })
	}
	next()
}

async function run() {
	try {

		const eventsCollection = client.db('eventsDB').collection('events')

		const registrationCollection = client
			.db('eventsDB')
			.collection('registration')

		app.post('/jwt', async (req, res) => {
			try {
				const userInfo = req.body;

				const token = jwt.sign(userInfo, process.env.JWT_Key, { expiresIn: '2h' });

				res.cookie('token', token, {
					httpOnly: true,
					secure: false
				})

				res.send({ success: true });
			} catch (error) {
				res.send({
					status: true,
					error: error.message,
				})
			}
		})

		app.get('/events', async (req, res) => {
			const result = await eventsCollection.find().limit(6).toArray()
			res.send(result)
		})

		app.get('/upcomingEvents', async (req, res) => {
			const upcomingEvents = await eventsCollection
				.find({ event_start: { $gte: today } })
				.sort({ event_start: 1 })
				.limit(6)
				.toArray()

			console.log(today)
			res.send(upcomingEvents)
		})

		app.get('/allevents',verifyFirebaseToken, async (req, res) => {
			const result = await eventsCollection
				.find()
				.sort({ event_created: -1 })
				.toArray()
			res.send(result)
		})

		app.get('/marathon/:id',verifyFirebaseToken, async (req, res) => {
			const id = req.params.id
			const query = { _id: new ObjectId(id) }
			const result = await eventsCollection.findOne(query)
			res.send(result)
		})

		app.delete('/marathon/:id', async (req, res) => {
			const id = req.params.id
			const query = { _id: new ObjectId(id) }
			const result = eventsCollection.deleteOne(query)
			res.send(result)
		})

		app.patch('/marathon/:id', async (req, res) => {
			const id = req.params.id
			const filter = { _id: new ObjectId(id) }
			const { count } = req.body
			console.log(count)
			const updatedData = {
				$set: {
					count: count,
				},
			}
			const result = await eventsCollection.updateOne(filter, updatedData)
			res.send(result)
		})

		app.get('/postedEvents', verifyFirebaseToken, verifyEmail, async (req, res) => {
			const email = req.query.email

			const query = {
				event_user: email,
			}

			const result = await eventsCollection.find(query).toArray()
			res.send(result)
		})

		app.get('/myapply',verifyFirebaseToken ,verifyEmail,  async (req, res) => {
			const email = req.query.email
			const { search } = req.query

			let query = {
				event_user: email,
			}

			if (!search.includes('null')) {
				console.log()

				query = {
					event_user: email,
					name: {
						$regex: search,
						$options: 'i',
					},
				}
			}

			const result = await registrationCollection.find(query).toArray()

			for (const event of result) {
				const eventId = event.marathonId
				const eventQuery = {
					_id: new ObjectId(eventId),
				}

				const marathon = await eventsCollection.findOne(eventQuery)
				
				event.name = marathon?.name
				event.start_date = marathon?.start_date
				event.deadline_date = marathon?.deadline_date
				event.location = marathon?.location
				event.count = marathon?.count
			}
			res.send(result)
		})

		app.delete('/myapply/:id', async (req, res) => {
			const id = req.params.id
			const query = {
				_id: new ObjectId(id),
			}

			const result = await registrationCollection.deleteOne(query)
			res.send(result)
		})

		app.post('/newMarathon', async (req, res) => {
			const marathon = req.body
			const result = await eventsCollection.insertOne(marathon)
			res.send(result)
		})

		app.post('/registration', async (req, res) => {
			const regiData = req.body
			const result = await registrationCollection.insertOne(regiData)
			// console.log(regiData);
			res.send(regiData)
		})

		app.put('/updatedMarathon/:id', async (req, res) => {
			const id = req.params.id

			const filter = { _id: new ObjectId(id) }
			const updatedMarathon = req.body
			const options = { upset: true }

			const updatedData = {
				$set: updatedMarathon,
			}

			const result = await eventsCollection.updateOne(
				filter,
				updatedData,
				options,
			)

			res.send(result)
		})

		app.patch('/updateApply/:id', async (req, res) => {
			const id = req.params.id
			const filter = { _id: new ObjectId(id) }
			const { first_name, last_name, git_link } = req.body

			const updateData = {
				$set: {
					first_name: first_name,
					last_name: last_name,
					git_link: git_link,
				},
			}
			const result = await registrationCollection.updateOne(filter, updateData)
			res.send(result)
		})

		app.patch('/updateCount/:id', async (req, res) => {
			const id = req.params.id
			const filter = { _id: new ObjectId(id) }
			const { count } = req.body
			console.log(count)
			const updatedCount = {
				$set: {
					count: count,
				},
			}

			const result = await eventsCollection.updateOne(filter, updatedCount)
			res.send(result)
		})


		

		// await client.db('admin').command({ ping: 1 })
		// console.log(
		// 	'Pinged your deployment. You successfully connected to MongoDB!',
		// )
	} finally {
		// await client.close();
	}
}
run().catch(console.dir)

app.get('/', (req, res) => {
	res.send('Events data is loading')
})

app.listen(port, () => {
	console.log(`Events data is loading on ${port}`)
})
