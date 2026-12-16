const { StatusCodes } = require('http-status-codes');
const asyncHandler = require('../../utils/asyncHandler');
const helpdeskService = require('./helpdesk.service');

const listTickets = asyncHandler(async (req, res) => {
  const tickets = await helpdeskService.listTickets(req.user);
  res.status(StatusCodes.OK).json(tickets);
});

const createTicket = asyncHandler(async (req, res) => {
  const ticket = await helpdeskService.createTicket(req.validated.body, req.user);
  res.status(StatusCodes.CREATED).json(ticket);
});

const updateTicket = asyncHandler(async (req, res) => {
  const ticket = await helpdeskService.updateTicket(req.params.id, req.validated.body, req.user);
  res.status(StatusCodes.OK).json(ticket);
});

const listAnnouncements = asyncHandler(async (_req, res) => {
  const announcements = await helpdeskService.listAnnouncements();
  res.status(StatusCodes.OK).json(announcements);
});

const createAnnouncement = asyncHandler(async (req, res) => {
  const announcement = await helpdeskService.createAnnouncement(req.validated.body, req.user);
  res.status(StatusCodes.CREATED).json(announcement);
});

module.exports = { listTickets, createTicket, updateTicket, listAnnouncements, createAnnouncement };
